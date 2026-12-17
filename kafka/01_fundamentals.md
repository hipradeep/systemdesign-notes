# Apache Kafka: Core Architecture & Fundamentals

## 1. The Paradigm Shift: Request-Response vs. Event Streaming

In modern system design, there are two primary patterns for communication between services:

### Request-Response (Synchronous/RPC)
*   **Mechanism:** Client makes a request to a server (e.g., via REST HTTP or gRPC) and waits for a response.
*   **Coupling:** High temporal coupling. Both services must be online, active, and reachable at the same time.
*   **Failure Propagation:** If the downstream service is down or slow, the upstream service is blocked and may fail.

> [!NOTE]
> **Remote Procedure Call (RPC)** is a communication pattern where a client executes a procedure on a remote server as if it were a local function call. It abstracts away the network communication details but introduces tight temporal coupling, as both systems must be online and responsive at the same time. Common modern implementations include **gRPC** and **Apache Thrift**.

### Event Streaming (Asynchronous/Publish-Subscribe)
*   **Mechanism:** A service publishes an "event" (a record of something that happened) to a stream. Downstream services read from the stream at their own pace.
*   **Coupling:** Low coupling. Services are independent. The producer does not know who consumes the message.
*   **Durability:** Events are saved and can be replayed or processed offline.

---

## 2. Message Queues (RabbitMQ) vs. Event Streaming (Kafka)

While both transport messages, they do so with fundamentally different architectures:

| Feature | Message Queues (e.g., RabbitMQ) | Event Streaming Platforms (e.g., Kafka) |
| :--- | :--- | :--- |
| **Data Lifecycle** | Messages are deleted immediately after consumption (transient). | Messages are persisted on disk and can be replayed (durable/immutable). |
| **Consumption Model** | **Smart Broker, Dumb Consumer**: Broker tracks who received what, routes messages, and deletes them. | **Dumb Broker, Smart Consumer**: Broker is a log stuffer. Consumers track their own read position (offsets). |
| **Scaling Reads** | Competing consumers pattern: multiple consumers drain a single queue. | Consumer Groups: partitions are mapped to specific consumers. |
| **Ordering** | Hard to maintain strict order across multiple consumers. | Guaranteed strict order within a single partition. |
| **Use Cases** | Task delegation, transaction workflows, push-notifications. | Event sourcing, analytics pipeline, real-time metrics, log aggregation. |

---

## 3. Core Architecture of a Kafka Cluster

An Apache Kafka deployment runs as a cluster. The core physical and logical components are:

```mermaid
graph TD
    ClientProd[Producers] -->|Publish Events| Cluster[Kafka Cluster]
    Cluster -->|Fetch Events| ClientCons[Consumer Groups]
    
    subgraph Cluster [Kafka Cluster]
        B1[Broker 1]
        B2[Broker 2]
        B3[Broker 3]
        
        K1[KRaft Controller / ZooKeeper] <--> B1
        K1 <--> B2
        K1 <--> B3
    end
```

### Broker
A single Kafka server is called a **Broker**. It is responsible for receiving messages from producers, storing them on disk, and serving them to consumers. 
- A typical Kafka cluster consists of multiple brokers to distribute the load and guarantee high availability.

### Cluster Coordination: ZooKeeper vs. KRaft
Historically, Kafka relied on Apache ZooKeeper to manage cluster metadata, leader elections, and configuration. Since Kafka 3.x/4.0, Kafka has moved to **KRaft** (Kafka Raft Metadata Mode), eliminating ZooKeeper.

| Feature | ZooKeeper Mode | KRaft Mode (Modern) |
| :--- | :--- | :--- |
| **Metadata Storage** | External ZooKeeper cluster. | Internal metadata topic (`@metadata`) managed by controller brokers. |
| **Controller Architecture** | A single broker is elected Controller; it syncs state with ZooKeeper. | A dedicated quorum of controller brokers runs the Raft consensus algorithm. |
| **Failover Speed** | Slow (seconds to minutes). Controller rebuilds state from ZooKeeper. | Fast (milliseconds). Metadata is already active in-memory in all controllers. |
| **Cluster Scale** | Limited to ~200,000 partitions. | Scales to millions of partitions. |

---

## 4. Log Anatomy: Topics, Partitions, and Offsets

### Topics
A **Topic** is a logical category or feed name to which events are published and from which consumers read.
*   **Logical Folder:** Analogous to a database table or a folder in a file system.
*   **Append-only & Immutable:** Once an event is written, it cannot be altered.
*   **Multi-Subscriber:** Supports multiple producers publishing to it and multiple consumer groups reading from it simultaneously.
*   **Retention:** Events are persisted on disk for a configurable duration (default: 7 days) or size limit, regardless of consumption.

```mermaid
gantt
    title Topic Partitions & Offsets
    dateFormat  X
    axisFormat %s
    
    section Partition 0
    Offset 0 : active, 0, 1
    Offset 1 : active, 1, 2
    Offset 2 : active, 2, 3
    Offset 3 : active, 3, 4
    
    section Partition 1
    Offset 0 : active, 0, 1
    Offset 1 : active, 1, 2
    Offset 2 : active, 2, 3
```

### Partitions
Topics are split into **Partitions**. Partitions are the unit of scalability in Kafka:
- A partition is an **ordered, immutable append-only sequence of records**.
- Each record in a partition is assigned a sequential, unique ID called an **offset**.
- **Crucial Rule:** Order is strictly guaranteed *only within a partition*, not across the entire topic.
- Partitions allow Kafka to scale horizontally because different partitions of a single topic can be hosted on different brokers.

### Offsets
An offset is a 64-bit integer that represents the position of a record within a partition.
- Offsets never change for a written record.
- Consumers read records sequentially from a partition and commit their read progress (current offset).

### Log Segments
Under the hood, Kafka does not write the entire partition into a single huge file on disk. Instead, it breaks the partition down into **Log Segments** (typically 1 GB in size or 7 days of duration by default).
- The "active" segment is the only one written to.
- Once a segment fills up, it is closed and a new active segment is opened. Closed segments can be cleaned up (deleted or compacted).
