# Product Design: E-Commerce Order Fulfillment (Choreography Saga)

This product design showcases an event-driven E-Commerce Checkout and Order Fulfillment pipeline built using Apache Kafka, leveraging the **Choreography-based Saga Pattern** to ensure consistency across microservices.

---

## 1. System Requirements

### Functional Requirements
1.  **Checkout Process:** Customer places an order.
2.  **Inventory Reservation:** Check stock and reserve items.
3.  **Payment Processing:** Securely charge client credit cards.
4.  **Delivery Dispatch:** Hand over orders to courier partners once paid.

### Non-Functional Requirements
*   **High Write Availability:** Ordering should never be blocked if shipping or payment systems are experiencing transient outages.
*   **Eventual Consistency:** System state must sync correctly. No "ghost" orders (paid but not processed) or double stock deductions.
*   **Self-Healing Rollbacks:** If payment fails, any reserved inventory must automatically be released back to the stock pool.

---

## 2. Architecture & Happy Path Event Flow

In the Choreography Saga model, services publish and consume events from Kafka topics independently:

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant OS as Order Service
    participant IS as Inventory Service
    participant PS as Payment Service
    participant DS as Delivery Service
    participant K as Kafka Cluster

    Customer->>OS: Checkout Order
    OS->>OS: Save local order (Status: PENDING)
    OS->>K: Publish: "order-created" (OrderID, Items)
    
    K->>IS: Read: "order-created"
    IS->>IS: Verify & deduct inventory stock
    IS->>K: Publish: "inventory-reserved" (OrderID, Items)

    K->>PS: Read: "inventory-reserved"
    PS->>PS: Charge credit card
    PS->>K: Publish: "payment-completed" (OrderID)

    K->>OS: Read: "payment-completed"
    OS->>OS: Update order status to CONFIRMED

    K->>DS: Read: "payment-completed"
    DS->>DS: Dispatch package
```

---

## 3. Compensating Path (Failure Rollback Flow)

Suppose the credit card charge fails. The system must release the reserved inventory and cancel the pending order:

```mermaid
sequenceDiagram
    autonumber
    participant OS as Order Service
    participant IS as Inventory Service
    participant PS as Payment Service
    participant K as Kafka Cluster

    K->>PS: Read: "inventory-reserved"
    PS->>PS: Attempt card charge (FAILED - Insufficient Funds)
    PS->>K: Publish: "payment-failed" (OrderID, Reason)

    Note over OS, IS: Compensating Transactions Triggered
    
    K->>IS: Read: "payment-failed"
    IS->>IS: Refund / Release reserved inventory stock
    IS->>K: Publish: "inventory-released" (OrderID)

    K->>OS: Read: "payment-failed"
    OS->>OS: Update local order status to CANCELLED / FAILED
```
