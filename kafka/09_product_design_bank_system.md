# Product Design: Distributed Banking System (Ledger, Fraud & Multi-DC HA)

A modern distributed banking system must process transfers reliably, audit them instantly, screen them for fraud in real-time, and survive complete datacenter failures. This product design shows how to architect such a banking system around Apache Kafka.

---

## 1. System Requirements

### Functional Requirements
1.  **Fund Transfer & Ledger:** Process money transfers between accounts. Store a strictly ordered, immutable ledger audit trail.
2.  **Fraud Screening:** Detect suspicious transaction patterns (e.g., rapid transfers, high-value anomalies) before settling funds.
3.  **Real-Time Balances:** Keep account balances updated with sub-second latency.

### Non-Functional Requirements
*   **Exactly-Once Guarantee:** Zero transaction duplicates or omissions (no double-spending, no disappearing funds).
*   **High Availability (Disaster Recovery):** The system must survive complete regional outages without losing data or losing consistency (active-active multi-region failover).
*   **Low Latency SLA:** Core transaction validation and fraud checks must complete in under 100ms.

---

## 2. Core Architecture: Exactly-Once Transaction Processing

The core banking engine uses Kafka Streams to read transfer requests, compute balances, log audits, and commit changes as an atomic transaction.

```mermaid
graph TD
    API[API Gateway] -->|Idempotent Write| RawTopic[Topic: transfers-raw]
    
    subgraph Transaction Pipeline [Kafka Streams Engine]
        RawTopic --> Stream[KStream: Parse Request]
        Stream -->|1. Balance Check| KTable[KTable: RocksDB Account Balances]
        Stream -->|2. Fraud Check| FraudEngine[KStream: Fraud Detection]
        Stream -->|3. Record Audit| AuditTopic[Topic: ledger-audit]
    end

    AuditTopic -->|JDBC Sink Connector| DB[(Database Audit Ledger)]
```

### Ensuring Exactly-Once Semantics (EOS)
Bank transfers cannot be processed "at least once" because retries would cause duplicate transactions. We configure the processing nodes with:
`processing.guarantee="exactly_once_v2"`

1.  **Transactional Write:** Kafka Streams writes the update to the balance topic (changelog), writes the audit record to `ledger-audit`, and commits the input offset to `__consumer_offsets` as a **single atomic transaction**.
2.  **All-or-Nothing:** If a processing node crashes mid-transaction, none of the outputs are visible to downstream consumers. The next node resumes processing from the last committed offset.
3.  **Read Committed Sinks:** Downstream connectors (e.g., SQL Audit Database) read from the topics using `isolation.level = read_committed`, preventing uncommitted or rolled-back transactions from syncing.

---

## 3. Real-Time Fraud Detection (Stream Processing)

To prevent fraud, the system monitors account transactions using **sliding time windows** in Kafka Streams to detect velocity anomalies (e.g., more than 3 transfers in under 10 seconds).

```mermaid
graph TD
    TransStream[transfers-raw] --> GroupByKey[Group by Sender Account]
    GroupByKey --> Window[Sliding Window: 10 Seconds]
    Window --> Count[Count Transactions]
    Count --> Filter{Count > 3?}
    Filter -->|Yes| Alert[Topic: fraud-alerts]
    Filter -->|No| Settle[Topic: transfers-approved]
```

### Kafka Streams Code Representation (Conceptual)
```java
// Group transactions by sender account ID
KStream<String, Transaction> transactions = builder.stream("transfers-raw");

KTable<Windowed<String>, Long> transactionCounts = transactions
    .groupBy((key, value) -> value.getSenderId(), Grouped.with(Serdes.String(), new TransactionSerde()))
    .windowedBy(TimeWindows.ofSizeWithNoGrace(Duration.ofSeconds(10)).advanceBy(Duration.ofSeconds(1)))
    .count(Materialized.as("windowed-transaction-counts"));

// Filter and flag accounts with velocity anomalies
transactionCounts.toStream()
    .filter((windowedKey, count) -> count > 3)
    .map((windowedKey, count) -> new KeyValue<>(windowedKey.key(), "Flagged: High velocity transactions"))
    .to("fraud-alerts", Produced.with(Serdes.String(), Serdes.String()));
```

---

## 4. Multi-Region Active-Active High Availability (HA)

A tier-1 bank must survive regional datacenter outages. We deploy two identical active clusters in Region A and Region B, replicating metadata and events using **MirrorMaker 2 (MM2)** or **Confluent Cluster Link**.

```mermaid
graph LR
    subgraph Region A [Region A - Primary Datacenter]
        AppA[Applications A] --> ClusterA[(Kafka Cluster A)]
    end

    subgraph Replication [Cross-Region Sync]
        ClusterA <-->|Active-Active Mirroring / MM2| ClusterB[(Kafka Cluster B)]
    end

    subgraph Region B [Region B - Disaster Recovery Datacenter]
        AppB[Applications B] --> ClusterB
    end
```

### Architectural Safeguards against Divergence

*   **Active-Active Topics:** Topics are mirrored bidirectionally. MirrorMaker automatically prepends a prefix to prevent infinite loop replication (e.g., `RegionA.transfers-raw` is replicated to Region B, and `RegionB.transfers-raw` is replicated to Region A).
*   **Idempotency Across Regions:** If a transaction failover occurs, client gateways retry their requests in Region B. The transaction IDs are deduplicated locally using the same transactional state stores.
*   **Offset Translation:** MirrorMaker translates consumer group offsets between clusters. If Region A goes down, consumers failover to Region B and resume reading from their exact relative position, preventing duplicate or skipped message processing.
*   **Split-Brain Prevention:** The cluster state is coordinated using a localized quorum. If connectivity between regions is lost, both datacenters process local transactions independently, and changes are merged when the link is restored.
