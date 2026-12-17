# Apache Kafka: Replication & High Availability

Kafka is designed as a distributed, partition-replicated, fault-tolerant system. It guarantees that data remains available and durable even if multiple brokers fail.

---

## 1. The Replication Model

Every partition in a Kafka topic can be replicated across multiple brokers. The scale of replication is controlled by the **Replication Factor** (typically set to `3` in production).

```mermaid
graph TD
    subgraph Topic A - Partition 0
        B1[Broker 1: LEADER]
        B2[Broker 2: FOLLOWER]
        B3[Broker 3: FOLLOWER]
    end
    
    Prod[Producer] -->|Writes to| B1
    B2 -.->|Pulls from| B1
    B3 -.->|Pulls from| B1
    Cons[Consumer] -->|Reads from| B1
```

### Partition Leader
*   For each partition, one broker is elected as the **Leader**.
*   **All writes and reads** go to the Partition Leader by default (to guarantee strict ordering). 
*   *Note:* Recent versions of Kafka support "follower fetching" to read from followers close to the consumer (e.g., in the same cloud availability zone), reducing cross-AZ network costs.

### Partition Followers
*   The remaining replicas are **Followers**.
*   They act like consumers—they poll the leader partition continuously and write incoming records to their local log to mirror the leader.
*   They do not write or serve data unless the leader fails.

---

## 2. In-Sync Replicas (ISR)

A follower replica is considered "In-Sync" if it keeps up with the leader. The set of all in-sync replicas is called the **ISR list**.

### What defines "In-Sync"?
*   Followers must send fetch requests to the leader regularly.
*   **`replica.lag.time.max.ms`** (Default: `30000ms` / 30s): The maximum time a follower can be behind the leader's log before being kicked out of the ISR list. If a follower crashes or falls behind for longer than this duration, the leader removes it from the ISR.

### The Durability Equation
To guarantee zero data loss, configure:
1.  Producer: `acks = all` / `-1`
2.  Topic/Broker: `min.insync.replicas = 2` (for replication factor of 3).
*   *Mechanics:* If one broker crashes, the ISR has 2 brokers. The write succeeds. If two brokers crash, the ISR has 1 broker. The write fails with `NotEnoughReplicasException`, preventing the leader from committing records that cannot be replicated, which protects data durability.

---

## 3. Consistency Boundaries: HW vs. LEO

Kafka manages two offset pointers to coordinate replication safety:

```
Replicas:
Leader:     [Msg 0] [Msg 1] [Msg 2] [Msg 3] (LEO = 4)
Follower 1: [Msg 0] [Msg 1] [Msg 2]         (LEO = 3) -> High Watermark (HW) = 3
Follower 2: [Msg 0] [Msg 1]                 (LEO = 2) -> Out of ISR if replica.lag.time.max.ms exceeds
```

```mermaid
graph TD
    subgraph Leader [Leader Replica - LEO = 4]
        L0[Offset 0: Msg A] --> L1[Offset 1: Msg B] --> L2[Offset 2: Msg C] --> L3["Offset 3: Msg D (Uncommitted)"]
    end

    subgraph Follower1 [Follower 1 ISR - LEO = 3]
        F1_0[Offset 0: Msg A] --> F1_1[Offset 1: Msg B] --> F1_2[Offset 2: Msg C]
    end

    subgraph Follower2 [Follower 2 Lagging - LEO = 2]
        F2_0[Offset 0: Msg A] --> F2_1[Offset 1: Msg B]
    end

    classDef committed fill:#d4edda,stroke:#28a745,stroke-width:1px;
    classDef uncommitted fill:#f8d7da,stroke:#dc3545,stroke-width:1px;
    
    class L0,L1,L2,F1_0,F1_1,F1_2,F2_0,F2_1 committed;
    class L3 uncommitted;
    
    %% High Watermark Indicator
    style L2 stroke:#005cbf,stroke-width:3px;
    style F1_2 stroke:#005cbf,stroke-width:3px;
```
*(Blue border indicates the **High Watermark (Offset 2)**: the highest offset replicated to all ISRs. Consumers cannot read past this offset.)*


### Log End Offset (LEO)
*   The offset of the next record to be written to the local partition log. Each replica (leader and followers) has its own LEO.

### High Watermark (HW)
*   The highest offset that has been replicated to **all In-Sync Replicas (ISR)**.
*   **The Consumer Boundary:** Consumers are only allowed to read up to the High Watermark.
*   *Why?* If consumers could read up to the leader's LEO and the leader crashed before the followers replicated Msg 2 and Msg 3, those messages would disappear from the system, resulting in dirty reads. Restricting reads to the HW prevents this.

---

## 4. Failover & Leader Election

If a partition leader broker crashes, the cluster must failover:

1.  The active controller (KRaft Quorum or ZooKeeper Controller) detects that the leader broker is down (via heartbeat failure).
2.  The controller selects a new leader for the partition from the **ISR list**.
3.  The controller writes this metadata change, and the remaining followers connect to the new leader.

### Unclean Leader Election (`unclean.leader.election.enable`)
*   What happens if all brokers in the ISR list crash, and only an out-of-sync broker (which has stale/missing data) is left?
*   **`unclean.leader.election.enable = false` (Default):** Do not elect out-of-sync followers. The partition becomes unavailable for writes/reads until the original leader recovers. **Prioritizes Consistency/Durability over Availability.**
*   **`unclean.leader.election.enable = true`:** Elect an out-of-sync follower. The partition is online, but data that was on the dead leader is permanently lost, and the log is truncated to match the new leader. **Prioritizes Availability over Consistency.**

---

## 5. Partition Leader Epochs

In older versions of Kafka, when a broker recovered, it truncated its log to the high watermark of the current leader to sync. If multiple network partitions and crashes occurred simultaneously, this could lead to silent data loss or log divergence.

To solve this, modern Kafka uses **Partition Leader Epochs**:
*   An epoch is a sequence number that increment whenever a new leader is elected.
*   Each record appended to the partition log contains the leader epoch in its header.
*   When a broker restarts, it asks the leader: *"What was the last offset you wrote during Epoch X?"* rather than truncating its log blindly to its own local HW. This ensures exact sync matching and prevents log divergence.
*   This metadata is stored in a `leader-epoch-checkpoint` file in each partition directory.
