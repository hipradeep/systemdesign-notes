This document serves as an interview preparation guide explaining how **Saga Orchestration** is implemented using **Apache Kafka** to achieve eventual consistency across the **Inventory Service** and **Issue to Patient Service** in the **Drug & Vaccine Distribution Management System (DVDMS)**.

---

## 1. High-Level Architecture Overview

In a distributed microservices environment like our DVDMS, when a patient is issued a drug or vaccine, we cannot use traditional distributed database transactions (like 2-Phase Commit) due to locking overhead, performance degradation, and single-point-of-failure risks.

Instead, we use the **Saga Pattern (Orchestration-based)**:
*   **Orchestrator Service:** A centralized coordinator that manages the lifecycle of the transaction, keeps track of the state, and decides when to trigger the next step or when to rollback.
*   **Inventory Service:** Manages stock levels, handles reservations, confirms stock reductions, and performs rollbacks.
*   **Issue to Patient Service:** Records patient issuance details and registers drug/vaccine administration.
*   **Apache Kafka:** Acts as the asynchronous message broker. Services communicate via event-driven commands and replies.

---

## 2. Kafka Topics & Consumer Groups Configuration

### A. Kafka Topics & Message Contracts

For a clean separation of concerns, the communication is structured through dedicated command and reply topics:
*   **inventory.commands** (`TOPIC_INVENTORY_COMMANDS`): Used by the Orchestrator to send commands (`ReserveStockCommand`, `ConfirmStockCommand`, `RollbackStockCommand`) to the Inventory Service.
*   **issue.commands** (`TOPIC_ISSUE_COMMANDS`): Used by the Orchestrator to send `CreateIssueCommand` to the Issue to Patient Service.
*   **orchestrator.replies** (`TOPIC_ORCHESTRATOR_REPLIES`): A shared reply topic where both the Inventory and Issue services publish their outcome events (`StockReservedEvent`, `IssueCreatedEvent`). The Orchestrator listens to this topic to advance the state machine.

### B. Consumer Groups Configuration

To ensure parallel scalability while preventing message duplicate processing, each service runs in a distinct **Consumer Group**:

*   **`orchestrator-group` (`GROUP_ID_ORCHESTRATOR`):**
    *   **Service:** `orchestrator-service` (consumes `orchestrator.replies`)
*   **`inventory-group` (`GROUP_ID_INVENTORY`):**
    *   **Service:** `inventory-service` (consumes `inventory.commands`)
*   **`issue-group` (`GROUP_ID_ISSUE`):**
    *   **Service:** `issue-to-patient-service` (consumes `issue.commands`)

#### Single-Partition Mapping Diagram

Since the system uses a single partition (`Partition 0`) for each topic, only one replica of each service consumes active traffic in each group, while other replicas act as standby nodes:

```text
=====================================================================================
            SINGLE-PARTITION KAFKA TOPICS & CONSUMER GROUPS IN DVDMS
=====================================================================================

1. Topic: "inventory.commands" (1 Partition)
   ┌───────────────────────┐
   │      Partition 0      │
   └──────────┬────────────┘
              │
              ├─────────────────────────┐
              ▼                         ▼
   ┌───────────────────┐      ┌───────────────────┐
   │  Inventory Svc-1  │      │  Inventory Svc-2  │ (Idle Standby)
   │    (consuming)    │      │   (not consuming) │
   └───────────────────┘      └───────────────────┘
   [ CONSUMER GROUP: "inventory-group" ]

-------------------------------------------------------------------------------------

2. Topic: "issue.commands" (1 Partition)
   ┌───────────────────────┐
   │      Partition 0      │
   └──────────┬────────────┘
              │
              ├─────────────────────────┐
              ▼                         ▼
   ┌───────────────────┐      ┌───────────────────┐
   │ Issue-to-Patient1 │      │ Issue-to-Patient2 │ (Idle Standby)
   │    (consuming)    │      │   (not consuming) │
   └───────────────────┘      └───────────────────┘
   [ CONSUMER GROUP: "issue-group" ]

-------------------------------------------------------------------------------------

3. Topic: "orchestrator.replies" (1 Partition)
   ┌───────────────────────┐
   │      Partition 0      │
   └──────────┬────────────┘
              │
              ├─────────────────────────┐
              ▼                         ▼
   ┌───────────────────┐      ┌───────────────────┐
   │  Orchestrator 1   │      │  Orchestrator 2   │ (Idle Standby)
   │    (consuming)    │      │   (not consuming) │
   └───────────────────┘      └───────────────────┘
   [ CONSUMER GROUP: "orchestrator-group" ]
```

---

## 3. End-to-End Execution Flow (The Happy Path)

```mermaid
sequenceDiagram
    participant Client
    participant Orchestrator as Orchestrator Service
    participant DB as Saga DB (PostgreSQL)
    participant Kafka as Kafka Broker
    participant Inventory as Inventory Service
    participant Issue as Issue-to-Patient Service

    Client->>Orchestrator: POST /issue (IssueRequestDto)
    activate Orchestrator
    
    Note over Orchestrator: Generate UUID (TransactionID)
    Orchestrator->>DB: Save Saga State (STARTED)
    
    Orchestrator->>Kafka: Publish ReserveStockCommand (Key: TransactionID)
    deactivate Orchestrator

    Kafka->>Inventory: Consume ReserveStockCommand
    activate Inventory
    Note over Inventory: Reserve stock locally
    Inventory->>Kafka: Publish StockReservedEvent (success=true)
    deactivate Inventory

    Kafka->>Orchestrator: Consume StockReservedEvent
    activate Orchestrator
    Orchestrator->>DB: Update State (STOCK_CONFIRMED)
    Orchestrator->>Kafka: Publish CreateIssueCommand (Key: TransactionID)
    deactivate Orchestrator

    Kafka->>Issue: Consume CreateIssueCommand
    activate Issue
    Note over Issue: Save issue record to DB
    Issue->>Kafka: Publish IssueCreatedEvent (success=true)
    deactivate Issue

    Kafka->>Orchestrator: Consume IssueCreatedEvent
    activate Orchestrator
    Orchestrator->>DB: Update State (COMPLETED)
    Orchestrator->>Kafka: Publish ConfirmStockCommand (Key: TransactionID)
    deactivate Orchestrator

    Kafka->>Inventory: Consume ConfirmStockCommand
    activate Inventory
    Note over Inventory: Finalize stock reduction (Permanent write)
    deactivate Inventory
```

---

## 4. Error Handling & Resiliency

This is the most critical part of the system. We handle both **business failures** (e.g. invalid request, validation failure) and **infrastructure/network failures** (lost messages, crashes).

### A. Business Failures & Compensating Transactions (Rollbacks)

If the inventory reservation succeeds, but the issue creation fails in the Issue-to-Patient service (e.g. patient registry validation failed):
1. `Issue to Patient Service` publishes `IssueCreatedEvent(success=false)`.
2. `Orchestrator` consumes this event, updates the Saga status to `ISSUE_CREATION_FAILED`.
3. `Orchestrator` triggers a **compensating transaction** by publishing a `RollbackStockCommand` to `inventory.commands`.
4. `Inventory Service` consumes the rollback command, releases the reserved items back into the available stock, and aborts the transaction.

### B. Infrastructure/Network Failures (Saga Timeout Scheduler)

If a service crashes or network lag causes a message to get lost, the Saga could get stuck in an intermediate state (e.g., `STOCK_CONFIRMED` but waiting indefinitely for a response from the Issue service).
*   **Solution:** We implement a self-healing **`SagaTimeoutScheduler`** in the Orchestrator service.
*   **Mechanism:** Every 60 seconds, a Spring `@Scheduled` task queries the `HsttSagaTransaction` repository for transactions stuck in the `STOCK_CONFIRMED` state for more than **5 minutes**.
*   **Recovery Action:** It updates the transaction status to `TIMED_OUT` (to prevent race conditions) and issues a `RollbackStockCommand` to release the reserved inventory, preventing resources from being locked indefinitely.

---

## 5. Key Interview Talking Points (Best Practices)

When the interviewer asks deeper questions, highlight these design details:

1. **Strict Ordering with Message Keys:**
   We use the `transactionId` (UUID) as the **Kafka Message Key** for all messages. Kafka hashes the key to determine the partition, ensuring all messages for a single transaction end up in the exact same partition and are processed in strict chronological order.

2. **Idempotency & De-duplication:**
   Kafka uses at-least-once delivery by default. To prevent double-booking, the participating services track `transactionId`s. If they receive a command for an already-processed transaction, they return the cached result or ignore the duplicate.

3. **Local Database Transactions** (`@Transactional`):
   We separate database persistence from Kafka publishing. The Orchestrator persists the Saga state to its DB using `@Transactional` before sending the command to Kafka. This ensures that we never publish a command for a transaction that we failed to persist.

---

### The Interview Answer (Keep it to 3 Core Points)

> "We chose **Apache Kafka** as the asynchronous backbone of our DVDMS for three main reasons: **Decoupling**, **Backpressure**, and **Guaranteed Order Execution**."

1. **Decoupling (System Resiliency):** 
   If we used synchronous REST APIs and our **Issue to Patient Service** crashed or slowed down, the **Inventory Service** would also crash or block. With Kafka, if the Issue Service is down, the Inventory Service can still reserve stock and buffer events in Kafka. The Issue Service simply catches up when it recovers.
2. **Backpressure (Load Absorption):** 
   During peak vaccination drives, there is a massive spike in transactions. Instead of overwhelming the patient database and causing thread-pool starvation, Kafka acts as a shock absorber. The Issue Service pulls and processes messages at its own pace (Rate Limiting).
3. **Guaranteed Ordering:** 
   By using the `transactionId` (UUID) as the Kafka message key, Kafka guarantees that all events for a specific vaccine reservation and issuance flow into the same partition and are processed in the exact chronological order, preventing race conditions like double booking.
