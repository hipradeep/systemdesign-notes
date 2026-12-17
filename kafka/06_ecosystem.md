# Apache Kafka: Ecosystem & Advanced Tools

While Kafka is a powerful event streaming log at its core, its ecosystem of tools turns it into a complete real-time data integration and processing platform.

---

## 1. Kafka Connect

Writing custom producer and consumer code for common systems (like copying database tables to Kafka, or copying Kafka topics to Elasticsearch) is repetitive and error-prone. **Kafka Connect** is a framework for connecting Kafka with external systems.

```mermaid
graph LR
    DB[(Database)] -->|JDBC Source Connector| Kafka((Kafka Cluster))
    Kafka -->|S3 Sink Connector| S3[AWS S3 Bucket]
```

### Key Concepts
*   **Source Connector:** Pulls data from an external system and writes it to Kafka topics (e.g., Debezium CDC for databases, JDBC Source, JMS).
*   **Sink Connector:** Reads data from Kafka topics and writes it to an external system (e.g., Elasticsearch, Snowflake, AWS S3, MongoDB).
*   **Configuration-Driven:** No code is written; connectors are deployed and configured via JSON configuration files using a REST API.
*   **Scalability:** Connect runs as a separate cluster. Tasks are distributed across worker nodes for high-throughput, fault-tolerant execution.

---

## 2. Kafka Streams

**Kafka Streams** is a client library for building real-time stream processing applications. It runs inside your standard JVM application (no separate processing cluster like Flink or Spark Streaming is required).

### Stateless vs. Stateful Processing
*   **Stateless Processing:** Operations that do not require remembering past events.
    *   *Examples:* `filter()` (e.g., keeping only payment events $> $100), `map()` (transforming JSON fields).
*   **Stateful Processing:** Operations that rely on multiple events or aggregations over time.
    *   *Examples:* `count()`, `reduce()`, windowing operations (e.g., "count website clicks per user over a rolling 5-minute window"), joining stream data with a database snapshot.

### KStream vs. KTable
Kafka Streams introduces two core abstractions for data:

```
KStream (Stream of Events)             KTable (Changelog / Current State)
[User1: Click A]                       [User1: Page A]
[User1: Click B]  ──────────────────>  [User1: Page B]  (Updates User1 state)
[User2: Click A]                       [User2: Page A]
```

*   **KStream (Fact stream):** Represents an append-only stream of immutable events. Each record is a standalone fact. (e.g., "User clicked button A", "User clicked button B").
*   **KTable (Changelog stream):** Represents the current state of a dataset. It is a view of a stream where new records overwrite previous records with the same key (a key-value map). (e.g., "User's current address is X", "User's current address updated to Y").

### Local State Stores (RocksDB)
For stateful operations, Kafka Streams stores aggregate state locally on the application server in an embedded key-value database called **RocksDB** (stored on disk).
*   To prevent data loss if the application server crashes, Kafka Streams replicates state changes to a hidden, compacted Kafka topic called a **Changelog Topic**.
*   If a node dies, a new node starts up, reads the changelog topic, and rebuilds the local RocksDB state.

---

## 3. Schema Registry

Kafka messages are just raw byte arrays. If a producer changes a message schema (e.g., renaming a JSON field from `cust_id` to `customer_id`), downstream consumers will crash when trying to parse the JSON.

**Confluent Schema Registry** solves this problem by serving as a central metadata repository for schemas.

```mermaid
sequenceDiagram
    autonumber
    Producer->>Schema Registry: Check/Register schema for topic "orders"
    Schema Registry-->>Producer: Return Schema ID: 42
    Producer->>Broker: Send bytes [Schema ID 42 + Record Value]
    Consumer->>Broker: Fetch bytes [Schema ID 42 + Record Value]
    Consumer->>Schema Registry: Request schema details for ID 42
    Schema Registry-->>Consumer: Return Avro/Protobuf schema
    Note over Consumer: Safely deserialize message bytes
```

### Serialization Formats
Instead of sending verbose JSON, applications use formats that support schema enforcement:
*   **Avro:** A binary serialization format that relies heavily on schemas.
*   **Protocol Buffers (Protobuf) / JSON Schema:** Also widely supported.

### Schema Compatibility Modes
The Schema Registry enforces validation rules to prevent producers from writing breaking changes:

| Compatibility Mode | Description | Upgrade Order |
| :--- | :--- | :--- |
| **BACKWARD (Default)** | Consumers using the *new* schema can read data written with the *old* schema. (Allows you to delete fields or add optional fields). | Upgrade **consumers** first. |
| **FORWARD** | Consumers using the *old* schema can read data written with the *new* schema. (Allows you to add new fields). | Upgrade **producers** first. |
| **FULL** | The schema is both backward and forward compatible. | Upgrade in any order. |
| **NONE** | No schema validation or compatibility checks are performed. | Risky for production. |
