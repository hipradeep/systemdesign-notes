# Transactions, Mempools & State Models

Transactions represent state transition requests. How these requests are structured, broadcasted, validated, and applied depends on the underlying state model of the blockchain.

---

## 1. The Transaction Lifecycle

A transaction undergoes several distinct stages before it is permanently sealed in the ledger:

```mermaid
flowchart TD
    Create[1. Client Creates Transaction] --> Sign[2. Private Key Cryptographic Signing]
    Sign --> Broadcast[3. Broadcast to P2P Network]
    Broadcast --> Mempool[4. Stored in Node's Local Mempool]
    Mempool --> Select[5. Validator Selects & Orders Transactions]
    Select --> Execute[6. Execution & State Transition Verification]
    Execute --> Propose[7. Propose New Block]
    Propose --> Cons[8. Consensus Engine Finalizes Block]
    Cons --> Commit[9. State Changes Committed to Disk]
```

### Key Stages
1.  **Creation**: The client defines inputs/outputs or targets a contract address and includes a fee.
2.  **Signing**: The client signs the transaction using their private key, creating a digital signature.
3.  **Propagation**: Nodes validate structural validity (correct signatures, sufficient funds) and forward it to peers.
4.  **Mempool (Memory Pool)**: Valid pending transactions sit in this temporary in-memory queue. Validators prioritize transactions based on fee-per-unit-of-computation.
5.  **Execution & Inclusion**: The validator executes the transactions sequentially, updates the state trie, and packs them into a new block, which is finalized by consensus.

---

## 2. State Paradigms: UTXO vs. Account/State Model

Blockchains track user balances using one of two primary architectural models.

```mermaid
graph TD
    subgraph "UTXO Model (e.g., Bitcoin)"
        direction LR
        TxIn1[Prev Tx Output: 1.5 BTC] --> Tx1[Tx 1]
        Tx1 --> TxOut1[New Tx Output Bob: 1.2 BTC]
        Tx1 --> TxOut2[New Tx Output Alice Change: 0.29 BTC]
        Tx1 --> Fee[Miner Fee: 0.01 BTC]
    end

    subgraph "Account Model (e.g., Ethereum)"
        direction TB
        A[Alice Bal: 1.5 ETH] -->|Send 1.2 ETH| StateEngine["State Transition Engine: Debit A, Credit B, Deduct Gas Fee"]
        B[Bob Bal: 0.5 ETH] --> StateEngine
        StateEngine --> A_new[Alice Bal: 0.29 ETH]
        StateEngine --> B_new[Bob Bal: 1.7 ETH]
    end
```

### UTXO (Unspent Transaction Output) Model
In the UTXO model, there are no "accounts" or "balances" stored in the database. Instead, the global state is simply a set of all **Unspent Transaction Outputs**.
*   **Balance Calculation**: A user's balance is computed by scanning the UTXO database and summing all outputs that can be unlocked by the user's private key.
*   **Transactions**: A transaction destroys one or more existing UTXOs (inputs) and creates one or more new UTXOs (outputs).
*   **Concurrency**: Excellent. Because transactions specify exactly which outputs they consume, independent transactions (consuming different UTXOs) can be executed in parallel.

### Account / State Model
In the Account model, the global state is a database of accounts with direct balances, smart contract code, and persistent storage.
*   **State Database**: A key-value store mapping `address -> account_info`.
*   **Transactions**: Transactions specify the recipient address, amount, data payload, and a sequential account counter called a **nonce** to prevent replay attacks.
*   **Concurrency**: Limited. Since transactions update global account balances, transactions interacting with the same account must be executed sequentially to prevent race conditions.

---

## 3. Comparison Matrix

| Architectural Dimension | UTXO Model (e.g., Bitcoin, Cardano) | Account Model (e.g., Ethereum, Solana) |
| :--- | :--- | :--- |
| **State Representation** | Graph of transaction inputs and outputs. | Global state tree mapping addresses to balances/storage. |
| **Transaction Structure** | Multiple inputs and outputs per transaction. | Simple sender, receiver, amount, nonce, and payload. |
| **Replay Protection** | Inherent (UTXO is consumed/destroyed). | Explicit (requires tracking account nonces). |
| **Concurrency & Parallelism** | **High**: Multiple independent transactions can run in parallel. | **Low**: Difficult to parallelize due to state contention. |
| **Smart Contract Capability** | Restricted / Functional (Plutus). | Rich / Turing-complete stateful contracts (Solidity/EVM). |
| **Privacy** | High (encourages using new addresses for changes). | Low (transactions are linked to a single public address). |
| **Storage Footprint** | Low (only active UTXO database needs to be fast). | High (requires tracking complex state trees on disk). |

---

## 4. Mempool Engineering & Transaction Ordering

The mempool is not a single database; every node maintains its own mempool. This design introduces several architectural challenges:

### Front-Running & Maximal Extractable Value (MEV)
Since pending transactions in the mempool are visible to everyone, validators or bots can view a user's transaction and insert their own transaction ahead of it by paying a higher gas fee.
*   **Sandwich Attacks**: A bot detects a large purchase transaction on a decentralized exchange, buys the asset first (driving up the price), lets the user buy, and then immediately sells the asset for a profit.
*   **Mitigation**: Private mempools (like Flashbots Protect) allow users to send transactions directly to validators, bypassing the public mempool.

### Transaction Serialization & Nonce Management (Account Model)
For a sender `0xAbc...`, transactions must be executed in strict sequential order based on their nonce:
*   If a sender broadcasts transaction $TX_{nonce=5}$ and $TX_{nonce=6}$, but $TX_{nonce=5}$ is delayed or dropped, $TX_{nonce=6}$ will wait in the mempool indefinitely.
*   Nodes must maintain transaction queues per sender address and enforce sorting: first by nonce, then by fee rate.

> [!TIP]
> **Dust Limit**: In UTXO-based chains, the network defines a minimum transaction output value ("dust limit"). This prevents the creation of micro-UTXOs that cost more in fees to spend than they are worth, which would otherwise bloat the memory requirements of the UTXO database.
