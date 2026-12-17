# Scalability & Layer 2 Architectures

As blockchain adoption increases, public networks hit capacity limits, leading to high transaction fees and slow processing times. Building scalable architectures is one of the most active fields in systems engineering.

---

## 1. The Scalability Trilemma

Coined by Vitalik Buterin, the Scalability Trilemma states that a blockchain can prioritize only two of the following three properties:

*(Visual representation below as a Mermaid relation diagram)*

```mermaid
graph TD
    Decentralization((Decentralization)) --- Security((Security))
    Security --- Scalability((Scalability))
    Scalability --- Decentralization
    
    style Decentralization fill:#f9f,stroke:#333;
    style Security fill:#bbf,stroke:#333;
    style Scalability fill:#f96,stroke:#333;
    
    note1[Choose Dec. + Sec.: Bitcoin, Ethereum L1]
    note2[Choose Sec. + Scal.: Traditional Finance, Centralized Servers]
    note3[Choose Dec. + Scal.: Low Security, High Risk of Collusion]
```

1.  **Decentralization**: Running a node is accessible to ordinary users (low hardware requirements).
2.  **Security**: The network can withstand attacks from powerful adversaries (high energy or capital costs).
3.  **Scalability**: The network can handle high transaction volume (TPS) and fast block times.

---

## 2. Layer 1 Scaling: Sharding

Layer 1 (L1) scaling changes the base protocol itself to increase throughput. The most prominent L1 architecture is **Sharding**.

Instead of requiring every node to process and store every transaction, the network is divided into smaller subsets called **Shards**.

*   **Network Sharding**: Splitting the peer-to-peer communication channels.
*   **Transaction Sharding**: Distributing transaction verification among different groups of validators.
*   **State Sharding**: Dividing the global database so that each shard only stores a segment of the account states.
*   **Cross-Shard Communication**: A significant design challenge. If Account $A$ on Shard 1 wants to send funds to Account $B$ on Shard 2, it requires a secure mechanism (such as two-phase commit protocols or receipt-proof patterns) to prevent double-spending across shard boundaries.

---

## 3. Layer 2 Scaling (Off-Chain Execution)

Layer 2 (L2) scaling protocols build on top of L1. The core philosophy is: **Execute transactions off-chain (fast and cheap), but commit verification data to L1 (inheriting L1 security).**

```mermaid
flowchart TD
    subgraph Layer 2 Execution
        User[Users] -->|Transact| Seq[Sequencer Node]
        Seq -->|Batches Tx & Computes State| Batch[Tx Batch + State Root]
    end

    subgraph Layer 1 Settlement
        Batch -->|Optimistic Rollup| OptContract[L1 Rollup Contract]
        Batch -->|ZK Rollup| ZkContract[L1 Rollup Contract]
        
        OptContract -->|Assumes Valid| VerifyOpt{Fraud Proof Challenge?}
        VerifyOpt -->|Yes: 7-day window| Slash[Slash Sequencer, Rollback State]
        VerifyOpt -->|No| FinalOpt[Finalized on L1]
        
        ZkContract -->|Submit ZK-SNARK/STARK| VerifyZk{Verify Validity Proof}
        VerifyZk -->|Success| FinalZk[Instant Finality on L1]
        VerifyZk -->|Fail| RejectZk[Reject Batch]
    end
```

### Rollups
Rollups bundle (roll up) hundreds of off-chain transactions into a single batch and post the transaction data to the Layer 1 chain.

#### 1. Optimistic Rollups (e.g., Arbitrum, Optimism)
*   **Execution**: Assumes all transactions in a batch are valid (hence "optimistic").
*   **Fraud Proofs**: During a **Challenge Window** (typically 7 days), anyone can submit a cryptographic proof showing that a transaction in the batch was invalid.
*   **Trade-off**: High throughput and cheap execution, but withdrawing funds back to L1 requires waiting 7 days for the challenge period to expire.

#### 2. Zero-Knowledge (ZK) Rollups (e.g., zkSync, Starknet)
*   **Execution**: Transactions are executed off-chain, and a cryptographic **Validity Proof** (ZK-SNARK or ZK-STARK) is generated.
*   **Validation**: The proof is submitted to a smart contract on L1. The contract verifies the proof mathematically.
*   **Trade-off**: Instant finality (no challenge window) and maximum security, but generating ZK proofs requires intensive compute power.

### Sidechains (e.g., Polygon PoS)
An independent blockchain that runs parallel to a parent blockchain (like Ethereum) and is connected via a two-way bridge.
*   **Consensus**: Has its own consensus mechanism (e.g., Proof of Stake) and validators.
*   **Security**: Does not inherit L1 security. If the sidechain's validator quorum colludes, they can steal bridged assets.

### State Channels (e.g., Lightning Network)
Two or more users lock funds in a multi-signature wallet on L1. They can then transact an unlimited number of times off-chain by signing state updates.
*   **Settlement**: When finished, they submit the final agreed state to L1 to close the channel.
*   **Use Case**: Highly efficient for micro-payments between static parties.
