# Blockchain Design: Architecture & Fundamentals

## 1. The Decentralized Paradigm: Peer-to-Peer (P2P) Networking

At its core, a blockchain is a decentralized, distributed ledger that records transactions across a network of computers. Unlike traditional client-server systems where a central database coordinates state, blockchains rely on a **Peer-to-Peer (P2P)** network.

```mermaid
graph TD
    classDef client fill:#f9f,stroke:#333,stroke-width:2px;
    classDef node fill:#bbf,stroke:#333,stroke-width:2px;
    classDef server fill:#f96,stroke:#333,stroke-width:2px;
    
    subgraph "Client-Server Architecture"
        C1(Client 1) --> Server[(Central Server)]
        C2(Client 2) --> Server
        C3(Client 3) --> Server
        
        class C1,C2,C3 client;
        class Server server;
    end

    subgraph "Peer-to-Peer (P2P) Architecture"
        P1((Node A)) <--> P2((Node B))
        P2 <--> P3((Node C))
        P3 <--> P4((Node D))
        P4 <--> P1
        P1 <--> P3
        P2 <--> P4
        
        class P1,P2,P3,P4 node;
    end
```

### Peer Discovery and Propagation
*   **Discovery**: Nodes find each other using seed nodes (hardcoded addresses of stable nodes) or peer exchange protocols (similar to Kademlia DHT).
*   **Propagation (Gossip Protocol)**: When a node receives a new transaction or block, it validates it and "gossips" (forwards) it to its connected peers. This ensures information spreads exponentially across the network.
*   **Network Latency & Forks**: High latency in block propagation can lead to temporary chain forks (two different blocks mined at the same time), which are resolved by consensus rules (e.g., longest-chain rule).

---

## 2. Distributed Ledger Technology (DLT) & Ledger State

A distributed ledger is a database that is consensually shared and synchronized across network nodes. A blockchain is a *specific type* of DLT where transactions are grouped into cryptographically linked blocks.

### State Transition Model
A blockchain can be modeled as a state transition system:

$$S_{t+1} = \text{APPLY}(S_t, TX)$$

*   $S_t$: Current state of the ledger (e.g., balances, contract states).
*   $TX$: A block or set of transaction mutations.
*   $\text{APPLY}$: The deterministic state transition function (e.g., EVM or UTXO execution engine).
*   $S_{t+1}$: The new, verified state of the ledger.

---

## 3. Node Types and Responsibilities

Nodes in a blockchain network have different hardware requirements and perform distinct roles:

| Node Type | Data Stored | Responsibilities | Hardware Requirements |
| :--- | :--- | :--- | :--- |
| **Archive Node** | Full history of all blocks + historical state at every block. | Serving historical queries, debugging smart contracts, auditing. | Extremely High (Multi-Terabyte SSDs) |
| **Full Node** | Full history of all blocks. Prunes intermediate state history. | Validating transactions/blocks, keeping track of current state, propagating transactions. | Moderate to High (1TB+ SSD, 16GB RAM) |
| **Light Node (SPV)** | Block headers only. | Verifying transaction existence using Merkle proofs without downloading the full chain. | Low (Mobile phones, Web browsers) |
| **Validator / Miner** | Full history (typically) + active state. | Competing or selected to propose new blocks, executing consensus protocols. | High (Compute-intensive: ASICs for PoW, high-uptime servers for PoS) |

---

## 4. Block Anatomy: Header vs. Body

A block consists of metadata (Header) and the actual transaction payload (Body).

```mermaid
classDiagram
    class Block {
        +BlockHeader Header
        +Transaction[] Transactions
    }
    class BlockHeader {
        +String ParentBlockHash
        +String MerkleRoot
        +UInt64 Timestamp
        +UInt32 DifficultyTarget
        +UInt32 Nonce
        +UInt32 BlockNumber
    }
    Block *-- BlockHeader
```

### Block Header Fields
*   **Parent Block Hash**: A cryptographic hash of the preceding block header. This links blocks sequentially, making it virtually impossible to alter historical blocks without recalculating every subsequent hash.
*   **Merkle Root**: A single hash representing the cryptographic summary of all transactions in the block body (computed using a Merkle Tree).
*   **Timestamp**: The approximate time when the block was created (must be within network-defined bounds).
*   **Difficulty Target / Bits**: The threshold that the block hash must meet (in PoW).
*   **Nonce (Number Used Once)**: An arbitrary counter modified to search for a valid block hash (in PoW).
*   **Block Number / Height**: The sequential index of the block (Genesis block is 0).

---

## 5. Blockchain Classifications

Blockchains are categorized based on access permissions (who can read/write data) and participation rules:

| Attribute | Public (Permissionless) | Private (Permissioned) | Consortium / Hybrid |
| :--- | :--- | :--- | :--- |
| **Access Control** | Open to anyone. | Restricted to a single organization. | Restricted to a group of pre-selected organizations. |
| **Consensus Participants** | Anonymous (PoW / PoS). | Trusted internal nodes (Raft / Paxos). | Trusted consortium members (PBFT / PoA). |
| **Transaction Speed** | Slow (High decentralization overhead). | Extremely Fast (Trusted network). | Moderate to Fast (Small number of nodes). |
| **Immutability** | Extremely High (Near impossible to rewrite). | Low (Can be overridden by the owner). | Medium to High (Requires collusion of members). |
| **Examples** | Bitcoin, Ethereum, Solana. | Hyperledger Fabric (Single Org), Corda. | Quorum, R3 Corda, Hyperledger (Consortium). |

> [!NOTE]
> **Consortium Blockchains** are often utilized in business-to-business (B2B) use cases (e.g., supply chain tracking among multiple global shipping companies). They offer the benefits of shared ledger technology without exposing sensitive business data to the general public.
