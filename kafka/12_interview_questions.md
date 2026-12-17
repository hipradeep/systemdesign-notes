# Apache Kafka: Famous Interview Questions & Answers

This document lists the most common and challenging Apache Kafka interview questions asked in senior software engineer and system design interviews, along with professional-grade answers.

---

### Q1: What makes Apache Kafka so fast? How does it achieve such high throughput?
**Answer:** Kafka is fast because it is designed around the operating system and hardware limits rather than JVM features:
1.  **Sequential I/O:** Kafka writes all records into an append-only log. Sequential writes to mechanical hard disks (and SSDs) are orders of magnitude faster than random writes because they require zero disk head seek time.
2.  **Zero-Copy (`sendfile`):** When sending data from disk to network sockets, standard apps copy data into JVM memory and then back to kernel sockets (4 copies, 4 context switches). Kafka bypasses user space using the OS `sendfile` system call, copying bytes directly from the OS Page Cache to the Network Card buffer (2 copies, 2 context switches).
3.  **OS Page Cache:** Kafka does not cache messages in the JVM heap, avoiding Garbage Collection overhead and memory footprint bloat. Instead, it relies on the OS Kernel to buffer data in free RAM (Page Cache).
4.  **Batching and Compression:** Kafka clusters and clients batch messages together for writes, replication, and reads, reducing network packet round-trips.

---

### Q2: What is the difference between Apache Kafka and a traditional Message Queue like RabbitMQ?
**Answer:** The fundamental architectural differences are:
*   **Data Persistence (Transient vs. Durable):** RabbitMQ is a transient queue; messages are deleted immediately after they are successfully consumed. Kafka is an immutable, append-only commit log; events are persisted on disk for a retention window (time/size-based) and can be replayed by consumers.
*   **Routing Logic (Smart Broker vs. Smart Consumer):** RabbitMQ has a "smart broker" that tracks message delivery states, routes them, and manages queues. Kafka is a "dumb broker" (it just appends bytes to disk); tracking the read progress (offsets) is the responsibility of the "smart consumer."
*   **Scalability:** RabbitMQ scales vertically or through clustering but struggles with massive message histories. Kafka scales horizontally by partition-sharding, supporting millions of writes/reads per second.

---

### Q3: Explain `acks=0`, `acks=1`, and `acks=all (-1)`. How do they relate to `min.insync.replicas`?
**Answer:** 
*   **`acks=0`:** The producer does not wait for any acknowledgment from the broker. Offers the highest speed but highest risk of data loss.
*   **`acks=1`:** The producer waits for the partition **leader** to write the message locally. If the leader crashes before replication, data is lost.
*   **`acks=all` (or `-1`):** The producer waits for the leader **and all In-Sync Replicas (ISR)** to acknowledge. 
*   **Relation to `min.insync.replicas`:** If `acks=all` is set, the write will fail if the number of active ISR brokers is below `min.insync.replicas`. For example, with a replication factor of 3 and `min.insync.replicas=2`, you can survive one broker outage. If two go down, the leader rejects writes to guarantee durability.

---

### Q4: How do you guarantee Zero Data Loss in a Kafka pipeline?
**Answer:** You must configure three layers to ensure zero data loss:
1.  **Producer Configuration:**
    *   Set `acks=all` (or `acks=-1`).
    *   Set `retries=Integer.MAX_VALUE` (and enable idempotency to prevent duplicate writes on retry).
2.  **Broker/Topic Configuration:**
    *   Replication Factor $\ge 3$.
    *   `min.insync.replicas=2` (guarantees at least one follower has replicated the data before the leader returns success to the producer).
    *   `unclean.leader.election.enable=false` (prevents out-of-sync replicas from becoming leader if all ISR replicas fail, prioritizing consistency over availability).
3.  **Consumer Configuration:**
    *   Set `enable.auto.commit=false` (manually commit offsets only after messages are successfully processed by your application logic, preventing skipped records on consumer crashes).

---

### Q5: What is a Consumer Group and how does partition rebalancing work? What is "Stop-the-World" eager rebalancing vs. Cooperative Sticky rebalancing?
**Answer:**
*   **Consumer Group:** A coordinated group of consumer instances sharing the reading load of a topic. Each partition in the topic is assigned to exactly one consumer in the group.
*   **Eager Rebalance (Stop-the-World):** When membership changes, all consumers revoke their current partition assignments, stop consuming, and join the Group Coordinator broker. The group is paused until new partitions are assigned.
*   **Cooperative Sticky Rebalance (Incremental):** Instead of stopping the world, consumers keep their existing partition assignments. The Group Coordinator determines which partitions need to move and only pauses consumption on those specific partitions. The rest of the group continues reading data without interruption.

---

### Q6: What is Consumer Lag? How do you monitor and resolve a rising Consumer Lag?
**Answer:**
*   **Definition:** Consumer Lag is the offset difference between the latest message written to a partition (Log End Offset) and the offset committed by the consumer group.
*   **Monitoring:** Use tools like Prometheus with JMX exporter, Burrow, or Confluent Control Center. **Never rely solely on CPU utilization**—a consumer can have 10% CPU usage but be completely stuck, causing lag to spike.
*   **Resolution:**
    1.  If CPU/Network bounds are the issue: **Scale Out** by increasing the topic partition count and adding more consumer instances to the group (up to the partition limit).
    2.  If downstream systems (like DBs) are slow: Implement **Multi-threaded processing** inside the consumer or use batch writes.
    3.  Tune fetch parameters (e.g., `max.poll.records`, `max.partition.fetch.bytes`) to align consumer fetch limits with processing capacity.

---

### Q7: What is Log Compaction? How does it differ from Log Deletion?
**Answer:**
*   **Log Deletion (`cleanup.policy=delete`):** Discards entire closed log segments when they exceed time limits (e.g., 7 days) or size limits.
*   **Log Compaction (`cleanup.policy=compact`):** Guarantees that Kafka will retain the **latest value** for each key within a topic partition. Compaction threads run in the background to clean up older, superseded records of duplicate keys.
*   **Use Cases:** Compacted topics are ideal for **Event Sourcing** (rebuilding state from a changelog), storing user profiles, or caching configuration tables.

---

### Q8: What is Partition Leader Epoch and what problem does it solve?
**Answer:**
*   **The Problem:** In older Kafka versions, when a follower replica crashed and recovered, it truncated its log to the current leader's High Watermark. Under complex network splits, this could lead to **silent data loss** or **log divergence** where a follower had different data at the same offset as the leader.
*   **The Solution:** Partition Leader Epoch inserts a sequence number (epoch) into the message metadata whenever a new leader is elected. When a follower recovers, it queries the leader for the exact offset written during that epoch before truncating its log, preventing log divergence and ensuring exact replica matches.

---

### Q9: How does Kafka guarantee Exactly-Once Semantics (EOS)?
**Answer:** Kafka guarantees EOS using a combination of two features:
1.  **Idempotent Producers:** Assigns a Producer ID (PID) and sequence numbers to records. If a write is retried, the broker checks the sequence ID and discards duplicates.
2.  **Transactional API:** Allows stream processors to read from a source topic, update local state (RocksDB), write to a destination topic, and write the consumed offset to `__consumer_offsets` inside a **single atomic transaction**. If a crash occurs, all changes are rolled back, and downstream consumers (reading with `read_committed`) see nothing.

---

### Q10: Why does Kafka Streams use RocksDB locally? How is state restored if the container crashes?
**Answer:**
*   **Why RocksDB:** Stateful operations (joins, windowed aggregations) require fast lookups. Storing gigabytes of state in the JVM heap causes severe Garbage Collection pauses. RocksDB is an embedded, out-of-heap key-value store that runs in-memory and on-disk, preventing GC overhead.
*   **State Restoration:** Every local RocksDB update is replicated asynchronously to a hidden, compacted Kafka topic called a **Changelog Topic**. If the application container crashes, a new instance restarts, reads the changelog topic from offset 0, and fully restores the local RocksDB state on the new node.

---

### Q11: Why is Apache Kafka needed in DVDMS (Distributed Vaccine Delivery Management System)? How does it support Saga Orchestration?
**Answer:**
We chose **Apache Kafka** as the asynchronous backbone of our DVDMS for three main reasons: **Decoupling**, **Backpressure**, and **Guaranteed Order Execution**:

1. **Decoupling (System Resiliency):** 
   If we used synchronous REST APIs and our **Issue to Patient Service** crashed or slowed down, the **Inventory Service** would also crash or block. With Kafka, if the Issue Service is down, the Inventory Service can still reserve stock and buffer events in Kafka. The Issue Service simply catches up when it recovers.

2. **Backpressure (Load Absorption):** 
   During peak vaccination drives, there is a massive spike in transactions. Instead of overwhelming the patient database and causing thread-pool starvation, Kafka acts as a shock absorber. The Issue Service pulls and processes messages at its own pace (Rate Limiting).

3. **Guaranteed Ordering:** 
   By using the `transactionId` (UUID) as the Kafka message key, Kafka guarantees that all events for a specific vaccine reservation and issuance flow into the same partition and are processed in the exact chronological order, preventing race conditions like double booking.

