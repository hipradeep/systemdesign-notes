# Apache Kafka: Saga Pattern for Distributed Transactions

In distributed microservices architectures, maintaining data consistency across different databases without blocking performance is a major challenge. The **Saga Pattern** is the industry standard for managing distributed transactions in an event-driven system.

---

## 1. Distributed Transactions & The Saga Pattern

### The Problem with Two-Phase Commit (2PC)
Traditionally, database consistency across multiple databases was handled by **Two-Phase Commit (2PC)**:
*   A coordinator asks all databases: *"Are you ready to commit?"* (Prepare Phase).
*   If all say yes, the coordinator commits them (Commit Phase).
*   **Drawback:** 2PC is a **blocking protocol**. If a database or coordinator crashes during the protocol, locks are held indefinitely, destroying write throughput and scalability in microservices.

### The Saga Pattern Solution
A **Saga** is a sequence of local transactions.
1.  Each service runs a local transaction that updates its own database.
2.  After the update, the service publishes an event to a Kafka topic.
3.  The next service listens to that event, executes its local transaction, and publishes its own event.
4.  If any local transaction fails, the Saga runs a series of **Compensating Transactions** (rollback actions) to undo the changes made by preceding local transactions.

---

## 2. Saga Execution Models: Choreography vs. Orchestration

There are two ways to implement the Saga pattern:

### 1. Choreography (Decentralized Event-Driven)
There is no central orchestrator. Each service listens to Kafka, performs its action, and publishes events. 

```mermaid
graph LR
    OrderSvc[Order Service] -->|OrderCreated| Kafka((Kafka Topic))
    Kafka -->|OrderCreated| PaymentSvc[Payment Service]
    PaymentSvc -->|PaymentProcessed| Kafka
    Kafka -->|PaymentProcessed| InventorySvc[Inventory Service]
```

*   **Pros:** Highly decoupled, simple, fits Kafka's reactive model naturally.
*   **Cons:** Hard to maintain and debug as the number of services grows (no single source of truth for the transaction flow).

### 2. Orchestration (Centralized Commander)
A dedicated service (the Orchestrator/Saga Coordinator) acts as the brain. It coordinates the steps by sending commands and receiving replies via Kafka.

```mermaid
graph TD
    subgraph Orchestrator [Saga Orchestrator Service]
        State[Saga State Machine]
    end

    Orchestrator -->|1. Deduct Inventory Cmd| InvTopic[Kafka: inventory-commands]
    InvTopic --> InvSvc[Inventory Service]
    InvSvc -->|2. Inventory Deducted Event| ReplyTopic[Kafka: saga-replies]
    ReplyTopic --> Orchestrator
    
    Orchestrator -->|3. Charge Card Cmd| PayTopic[Kafka: payment-commands]
    PayTopic --> PaySvc[Payment Service]
    PaySvc -->|4. Payment Completed Event| ReplyTopic
```

*   **Pros:** Easy to understand, debug, and model complex flows (state machine is explicit).
*   **Cons:** The Orchestrator becomes a single point of failure (though mitigated by making it stateless and storing state in Kafka/DB).
