# Product Design: Real-Time Inventory Management System

This product design details a high-throughput, real-time inventory management system designed to track product stock levels across multiple warehouses and storefront sales channels (e.g., Shopify, Amazon, Physical Retail).

---

## 1. System Requirements

### Functional Requirements
1.  **Stock Tracking:** Maintain an accurate count of available inventory per SKU (Stock Keeping Unit).
2.  **Stock Adjustments:** Process immediate stock updates from various sources:
    *   *Sales/Checkout deductions* (Sales channels).
    *   *Returns/Restocking additions* (Customer service).
    *   *Warehouse arrival replenishments* (Logistics).
3.  **Low-Stock Alerts:** Automatically broadcast notifications to procurement systems when an item's stock drops below a defined threshold.
4.  **Multi-Channel Sync:** Publish stock adjustments immediately to downstream storefront systems to prevent overselling.

### Non-Functional Requirements
*   **Prevent Overselling (High Concurrency):** Ensure stock levels never drop below zero, even during flash sales with thousands of concurrent checkout requests for the same SKU.
*   **Strict Processing Order:** Ensure that stock additions and subtractions are processed sequentially to avoid negative counts or race conditions.
*   **Resiliency:** The system must survive partition failures without losing audit records of stock movements.

---

## 2. System Architecture

```mermaid
graph TD
    Sales[Storefront Sales] -->|Deduct Stock| AdjTopic[Topic: inventory-adjustments]
    Warehouse[Warehouse Arrivals] -->|Add Stock| AdjTopic
    Returns[Customer Returns] -->|Add Stock| AdjTopic
    
    subgraph Streams Engine [Kafka Streams Processor]
        AdjTopic --> GroupByKey[Group adjustments by SKU]
        GroupByKey --> BalanceTable[KTable: RocksDB SKU Stock State]
        BalanceTable --> CheckThreshold{Stock < Threshold?}
        CheckThreshold -->|Yes| AlertTopic[Topic: low-stock-alerts]
        BalanceTable --> SyncTopic[Topic: inventory-sync-storefronts]
    end

    SyncTopic -->|Kafka Connect Sinks| Shopify[Shopify Sync]
    SyncTopic -->|Kafka Connect Sinks| Amazon[Amazon Storefront Sync]
```

---

## 3. Concurrency Control & Preventing Race Conditions

A classic bug in inventory systems is the **Race Condition**: two concurrent requests read a stock level of `1`, both attempt to decrement it, and both succeed, resulting in an illegal stock level of `-1` (overselling).

### How Kafka Solves Concurrency Without Database Locks
Kafka uses **key-based partitioning** to solve this at the architecture level without requiring heavy relational database row locks:

```
[Storefront Deducts SKU-99] ──┐
[Warehouse Adds SKU-99]      ──┼─> [Partitioner] ─(hash("SKU-99"))─> [Partition 2] ─> [Single Thread Consumer]
[Customer Returns SKU-99]    ──┘
```

1.  **Partition Routing:** Every event published to the `inventory-adjustments` topic uses the **SKU ID** as the message key.
2.  **Single Thread Processing:** Kafka guarantees that all records with the same key are routed to the **same partition**. Furthermore, a single partition is assigned to **exactly one consumer thread** inside the processor group.
3.  **No Locks Needed:** Because all events for `SKU-99` are queued sequentially in Partition 2 and processed one-by-one by a single thread, race conditions are physically impossible. The stock level is updated sequentially without requiring any distributed database locks, maintaining sub-millisecond throughput.

---

## 4. Real-Time Stream Processing & Threshold Alerts

We use Kafka Streams to aggregate the stream of adjustments into a stateful **KTable** representing the current stock.

### Processing Logic
1.  **State Aggregation:** The system starts with an initial stock count and continuously aggregates incoming positive or negative values (e.g., `+100` replenishment, `-1` sale).
2.  **RocksDB Cache:** The current stock level of each SKU is cached locally in an embedded **RocksDB state store** for instant lookup.
3.  **Alert Generation:** The stream processor compares the aggregated stock value against the item's safety threshold. If the stock level crosses below the threshold, it immediately emits a JSON record to the `low-stock-alerts` topic.

### Conceptual Kafka Streams Aggregation Code
```java
KStream<String, InventoryAdjustment> adjustments = builder.stream("inventory-adjustments");

// Aggregate adjustments into a stateful KTable
KTable<String, Long> currentStock = adjustments
    .groupByKey(Grouped.with(Serdes.String(), new AdjustmentSerde()))
    .aggregate(
        () -> 0L, // Initial value
        (sku, adjustment, aggregateStock) -> aggregateStock + adjustment.getQuantityChange(),
        Materialized.<String, Long, KeyValueStore<Bytes, byte[]>>as("sku-stock-store")
            .withKeySerde(Serdes.String())
            .withValueSerde(Serdes.Long())
    );

// Monitor stock level thresholds for alerts
currentStock.toStream()
    .filter((sku, stockLevel) -> stockLevel < getSafetyThreshold(sku))
    .map((sku, stockLevel) -> new KeyValue<>(sku, "Low Stock Warning! Current Level: " + stockLevel))
    .to("low-stock-alerts", Produced.with(Serdes.String(), Serdes.String()));
```
*(The `sku-stock-store` RocksDB state is backed up to a compacted Kafka changelog topic automatically, ensuring full state restoration in case of node failure.)*
