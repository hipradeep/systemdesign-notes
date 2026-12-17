# Apache Kafka: Consumer Deep Dive & Coordination

Kafka Consumers pull data from Kafka brokers. They are highly coordinated to scale data consumption and handle failures gracefully.

---

## 1. Consumer Groups & Read Scalability

A **Consumer Group** is a set of consumers that cooperate to consume data from one or more topics. 

### Rules of Partition Allocation
1.  **Strict Mapping:** Within a consumer group, each partition of a topic is assigned to **exactly one** consumer.
2.  **No Parallelism Overload:** If you have more consumers than partitions in a group, the extra consumers sit idle as backups.
3.  **Horizontal Scaling:** To scale consumption throughput, increase the number of partitions for a topic and add consumers to match that number.

```mermaid
graph TD
    subgraph Topic A [Topic A - 3 Partitions]
        P0[Partition 0]
        P1[Partition 1]
        P2[Partition 2]
    end

    subgraph Group [Consumer Group]
        C1[Consumer 1]
        C2[Consumer 2]
        C3[Consumer 3 (Idle)]
    end

    P0 --> C1
    P1 --> C2
    P2 --> C2
    style C3 fill:#ff9999,stroke:#333,stroke-width:2px;
```
*Note: In the diagram above, if Consumer 2 is handling Partition 1 and 2, and Partition 3 doesn't exist, Consumer 3 is idle. If Consumer 2 dies, Consumer 3 will take over its partitions.*

---

## 2. Partition Assignment Strategies

The allocation of partitions to group members is determined by the **Partition Assignment Strategy** configured on the consumers (`partition.assignment.strategy`):

### 1. Range Assigner (Default)
*   Groups partitions on a per-topic basis. It divides the partitions of a topic sequentially among the consumers.
*   *Downside:* If a group consumes from multiple topics, the first consumers in the alphabetical list can get overloaded (e.g., Consumer 1 gets Partition 0 of Topic A and Partition 0 of Topic B, while Consumer 2 gets Partition 1 of both).

### 2. Round-Robin Assigner
*   Lays out all partitions from all subscribed topics and assigns them one by one to consumers in a circular fashion.
*   Provides a much more uniform distribution of partitions across consumers.

### 3. Sticky Assigner
*   Aims to balance partitions while keeping partition movements to a minimum during rebalances.
*   When a consumer joins or leaves, it keeps as many existing assignments as possible rather than redistributing everything from scratch.

### 4. Cooperative Sticky Assigner (Modern Default)
*   Uses **incremental cooperative rebalancing**.
*   Instead of stopping the entire consumer group during a rebalance (Eager Rebalance - "Stop the World"), it only pauses consumption for the specific partitions that are moving between consumers. Others continue processing normally.

### Consumer Group Rebalance Protocol (Failover Scenario)
When a consumer crashes or joins, the Group Coordinator (a designated Kafka Broker) orchestrates a rebalance:

```mermaid
sequenceDiagram
    autonumber
    participant C1 as Consumer 1 (Elected Leader)
    participant C2 as Consumer 2 (Follower)
    participant Coord as Group Coordinator (Broker)

    Note over C1, C2: Both consumers active & polling partitions
    C2-->>Coord: Stopped sending heartbeats (Crashed)
    Note over Coord: session.timeout.ms (e.g., 45s) expires
    Note over Coord: Coordinator initiates Rebalance phase
    
    C1->>Coord: Poll / Heartbeat
    Coord-->>C1: Error: REBALANCE_IN_PROGRESS
    
    C1->>Coord: JoinGroup Request
    Note over Coord: Coordinator waits for all alive members to join
    Coord-->>C1: JoinGroup Response (Elected C1 as Leader, returns member list)
    
    Note over C1: Runs Partition Assignment Strategy (e.g., Range/Sticky)
    
    C1->>Coord: SyncGroup Request (contains partition assignments)
    Coord-->>C1: SyncGroup Response (assigns partitions to C1)
    Note over C1: Resumes polling assigned partitions
```

---


## 3. Offset Management & Committing

Consumers track their progress by committing the offsets of the messages they have successfully processed. Offsets are written to a special internal Kafka topic: `__consumer_offsets`.

```mermaid
sequenceDiagram
    autonumber
    Consumer->>Broker: Poll records
    Broker->>Consumer: Return Batch (Offsets 100-105)
    Note over Consumer: Process Offset 100-105
    alt Auto Commit (enable.auto.commit = true)
        Note over Consumer: Background thread commits offset 105 every 5s
    else Manual Commit (enable.auto.commit = false)
        Consumer->>Broker: Commit offset 105 (commitSync / commitAsync)
    end
```

### Auto-Commit (`enable.auto.commit = true`)
*   The consumer automatically commits the latest offset returned by `poll()` at a fixed interval (configured by `auto.commit.interval.ms`, default `5s`).
*   **Risk:** At-least-once / Duplicate processing. If the consumer crashes 3 seconds after polling (before committing), the next consumer taking over will reprocess the last 3 seconds of messages.

### Manual Commit (`enable.auto.commit = false`)
*   The application explicitly decides when to commit offsets.
*   **`commitSync()`**: Blocks the consumer thread until the broker responds to the commit request.
    *   *Pros:* Highly reliable; you know exactly if the commit succeeded.
    *   *Cons:* Blocks execution, reducing throughput.
*   **`commitAsync()`**: Sends the commit request and immediately continues processing the next records without waiting for a response.
    *   *Pros:* Non-blocking, high performance.
    *   *Cons:* If a commit fails, retrying could commit an older offset over a newer one. (Usually resolved by committing synchronously on consumer shutdown).

### Consumer Lag (The Core Operational Metric)
*   **Definition:** The difference between the latest message written to a partition (Log End Offset) and the latest offset processed and committed by the consumer group.
*   **Formula:** `Consumer Lag = LogEndOffset (LEO) - CommittedOffset`
*   **Significance:** It is the primary metric for monitoring whether your consumer application is keeping up with incoming traffic. A steadily rising lag indicates a bottleneck, requiring you to optimize partition processing times, or scale out by increasing partition count and adding more consumers.


---

## 4. Error Handling & Dead Letter Topics (DLT)

When message processing fails (due to bad payload format, network errors, etc.), you must handle the error without blocking the partition.

```mermaid
graph TD
    Source[Raw Events Topic] --> Consumer[Consumer App]
    Consumer -->|Process Success| DB[(Database)]
    Consumer -->|Parsing/Fatal Error| DLT[Dead Letter Topic]
    Consumer -->|Transient Network Error| Retry[Retry Topic with Delay]
    Retry -->|Process Success| DB
    Retry -->|Max Retries Exceeded| DLT
```

### 1. Stop and Retry (Block the Partition)
*   Pause consumption of that partition and retry processing the same message.
*   *Use case:* When downstream database or dependency is down.
*   *Con:* Blocks all subsequent messages in the partition.

### 2. Dead Letter Topic (DLT)
*   Catch the exception, write the bad record to a separate topic (e.g., `orders-dlt`), commit the offset, and move on.
*   *Use case:* "Poison pill" messages (corrupted JSON, validation errors).
*   *Benefit:* Keeps the pipeline moving. Engineers can inspect the DLT later and replay the fixed messages.

### 3. Non-blocking Retry Topics
*   If a transient error occurs, write the message to a retry topic (e.g., `orders-retry-5m`) which is consumed by a separate consumer with a delay.
*   If it fails multiple times, it is pushed to the DLT.
