# Enterprise Blockchain Architecture (Hyperledger Fabric)

Enterprise blockchains are private, permissioned networks tailored for business use cases. They require identity verification, high transactional throughput, data privacy, and modularity.

---

## 1. Architectural Paradigm: Execute-Order-Validate

Traditional public blockchains follow an **Order-Execute** model:
1.  Consensus nodes order transactions into a block.
2.  All nodes execute the transactions to update their state.

*Limitation*: Every node must execute every transaction. This restricts throughput, prevents parallel execution, and requires smart contract code to be public.

### The Hyperledger Fabric Model
Fabric introduces the **Execute-Order-Validate** paradigm, which splits the transaction lifecycle into three distinct phases handled by specialized node types:

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Endorser as Endorsing Nodes
    participant Orderer as Ordering Service (Raft)
    participant Committer as Committing Nodes

    Client->>Endorser: 1. Propose Transaction (Simulate execution)
    Note over Endorser: Run Chaincode in Sandbox.<br/>Read/Write Sets generated.
    Endorser-->>Client: Return Proposal Response (Signature)
    
    Client->>Orderer: 2. Broadcast Endorsed Tx (Read/Write Sets + Signatures)
    Note over Orderer: Order Transactions into Blocks.<br/>No execution.
    Orderer-->>Committer: Deliver Block
    
    Note over Committer: 3. VALIDATE & COMMIT
    Note over Committer: Check Endorsement Policy.<br/>Verify Read-Set (Double-spending check).
    Committer->>Committer: Apply Write-Set to State DB (CouchDB/LevelDB)
```

---

## 2. Key Components of Hyperledger Fabric

Unlike public blockchains where components are tightly coupled, Fabric is designed with a plug-and-play modular architecture.

### Identity Management & MSP
*   **Membership Service Provider (MSP)**: Translates cryptographic identities (X.509 digital certificates issued by a Certificate Authority) into roles and permissions on the network.
*   Every entity (client, peer, orderer) must have a valid identity to interact with the network.

### Peers (Endorsing & Committing Nodes)
*   **Endorsing Peers**: Execute chaincode (smart contracts) in isolated docker containers to simulate transactions and sign the resulting "Read/Write set".
*   **Committing Peers**: Receive ordered blocks, validate endorsements, double-check version concurrency (read-set checks), and commit changes to the state ledger.

### Ordering Service (Orderer)
*   A quorum of nodes running a crash-fault-tolerant consensus algorithm (typically **Raft**).
*   **Role**: Orders transactions chronologically, packages them into blocks, and distributes blocks to peers. It does *not* read or execute transactions, protecting data confidentiality.

---

## 3. Privacy Mechanisms: Channels & Private Data

Enterprise environments require strict data isolation between competing entities on the same network.

### Channels
A channel is a private sub-network of peers. Transactions on a channel are visible only to the peers joined to that channel.
*   **Ledgers**: Each channel has its own independent ledger and state database.
*   **Chaincode**: Smart contracts are deployed to specific channels.

### Private Data Collections (PDC)
When channels are too heavy (e.g., you want to keep a specific transaction private between Org A and Org B, but both are on a larger channel with Org C), a PDC is used.
*   **Mechanisms**:
    *   The raw private data is sent peer-to-peer (via gossip protocol) only to authorized peers and stored in a private database.
    *   A cryptographic hash of the private data is sent to the ordering service and written to the public channel ledger.
    *   **Verification**: Unauthorized peers (Org C) see only the hash on the public ledger. They can verify that a transaction occurred, but cannot view the contents.

---

## 4. State Storage: LevelDB vs. CouchDB

Fabric stores the current state in a state database (World State).
*   **LevelDB**: A fast, key-value database. It only supports key-value queries (e.g., get, put, delete).
*   **CouchDB**: A document database. It supports JSON queries (e.g., querying state by field attributes like `"color": "blue"`), which is critical for complex business logic.
