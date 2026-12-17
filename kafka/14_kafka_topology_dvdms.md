This document provides a detailed explanation of the Kafka topology (Topics, Partitions, and Consumer Groups) configured for the **Drug & Vaccine Distribution Management System (DVDMS)** Saga Orchestration, with concrete examples, flow steps, and diagrams of the single-partition design.

---

## 1. Core Kafka Components in DVDMS

### A. Topics (The Channels)
We use three distinct topics to isolate command instructions from processing replies:
1.  **`inventory.commands`**: Channels stock reservation and rollback commands to the Inventory Service.
2.  **`issue.commands`**: Channels vaccine/drug administration commands to the Issue-to-Patient Service.
3.  **`orchestrator.replies`**: A shared reply channel where both services publish their success or failure events back to the Saga Orchestrator.

### B. Partitions (The Queues)
In this project, each topic is configured with a **single partition** (`Partition 0`). This has two main effects:
*   **Guaranteed Global Order:** Messages are read in the exact order they are written.
*   **Single Active Consumer:** Only one consumer instance per group can process messages at any time.

### C. Consumer Groups (The Teams)
Each service runs in its own distinct Consumer Group to ensure decoupled, independent processing rates:
*   **`orchestrator-group`** (`GROUP_ID_ORCHESTRATOR`): Consumes `orchestrator.replies`.
*   **`inventory-group`** (`GROUP_ID_INVENTORY`): Consumes `inventory.commands`.
*   **`issue-group`** (`GROUP_ID_ISSUE`): Consumes `issue.commands`.

---

## 2. Single-Partition Topology & Standby Diagram

With a single partition, if you run multiple instances of a service, only **one** instance will actively consume messages, while the others remain in **hot-standby** mode for automatic failover.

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

## 3. Step-by-Step Message Flow (Happy Path Example)

Let us follow a single transaction where patient **John Doe** receives **1 dose of Pfizer Vaccine (Batch #P-998)**.

*   **Transaction ID (UUID):** `550e8400-e29b-41d4-a716-446655440000`

### Step 1: Orchestrator Initiates Stock Reservation
*   **Action:** The Orchestrator writes a `ReserveStockCommand` message to `inventory.commands`.
*   **Message Details:**
    *   **Topic:** `inventory.commands` (Partition 0)
    *   **Payload:** `{ "transactionId": "550e8400-e29b...", "itemId": "Pfizer-Batch-998", "quantity": 1 }`
*   **Active Consumer:** `Inventory Svc-1` consumes the message, updates its local database, and reserves the stock.

### Step 2: Inventory Confirms Reservation
*   **Action:** `Inventory Svc-1` publishes a `StockReservedEvent` to `orchestrator.replies`.
*   **Message Details:**
    *   **Topic:** `orchestrator.replies` (Partition 0)
    *   **Payload:** `{ "transactionId": "550e8400-e29b...", "status": "RESERVED", "success": true }`
*   **Active Consumer:** `Orchestrator 1` consumes the event, updates the Saga state in PostgreSQL to `STOCK_CONFIRMED`.

### Step 3: Orchestrator Triggers Patient Issuance
*   **Action:** The Orchestrator writes a `CreateIssueCommand` to `issue.commands`.
*   **Message Details:**
    *   **Topic:** `issue.commands` (Partition 0)
    *   **Payload:** `{ "transactionId": "550e8400-e29b...", "patientName": "John Doe", "itemId": "Pfizer-Batch-998" }`
*   **Active Consumer:** `Issue-to-Patient 1` consumes the command, writes the issuance record to its database.

### Step 4: Issue Service Confirms Record Creation
*   **Action:** `Issue-to-Patient 1` publishes an `IssueCreatedEvent` to `orchestrator.replies`.
*   **Message Details:**
    *   **Topic:** `orchestrator.replies` (Partition 0)
    *   **Payload:** `{ "transactionId": "550e8400-e29b...", "issueId": "ISS-99822", "success": true }`
*   **Active Consumer:** `Orchestrator 1` consumes the event, updates the Saga state in PostgreSQL to `COMPLETED`.

### Step 5: Orchestrator Finalizes Stock Reduction
*   **Action:** The Orchestrator writes a `ConfirmStockCommand` to `inventory.commands`.
*   **Message Details:**
    *   **Topic:** `inventory.commands` (Partition 0)
    *   **Payload:** `{ "transactionId": "550e8400-e29b...", "itemId": "Pfizer-Batch-998", "quantity": 1 }`
*   **Active Consumer:** `Inventory Svc-1` consumes the command and changes the stock status from "Reserved" to permanent "Deducted" in the database.

---

## 4. Summary of Partition Entries Written Per Transaction

For a single successful transaction, a total of **5 message entries** are written across the partitions:

| Message Order | Topic | Message Name (Payload type) | Producer | Consumer |
| :--- | :--- | :--- | :--- | :--- |
| **1** | `inventory.commands` | `ReserveStockCommand` | Saga Orchestrator | Inventory Service |
| **2** | `orchestrator.replies` | `StockReservedEvent` | Inventory Service | Saga Orchestrator |
| **3** | `issue.commands` | `CreateIssueCommand` | Saga Orchestrator | Issue-to-Patient Service |
| **4** | `orchestrator.replies` | `IssueCreatedEvent` | Issue-to-Patient Service | Saga Orchestrator |
| **5** | `inventory.commands` | `ConfirmStockCommand` | Saga Orchestrator | Inventory Service |

### Compensating Path (Rollback Example)
If Step 4 fails (e.g. John Doe already has an active vaccine record), the Issue Service publishes `IssueCreatedEvent(success=false)`.
1. The Orchestrator skips Step 5 and instead writes a **`RollbackStockCommand`** to `inventory.commands` (Total partition entries = **4 messages**).
2. The Inventory Service releases the reserved dose of Pfizer vaccine back to stock.
