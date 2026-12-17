# Blockchain System Design: Architectural Interview Questions

This module contains core system design and architectural questions commonly asked during technical interviews for blockchain architects and systems engineers.

---

### Question 1: Explain the architectural trade-offs between the UTXO and Account models.
**Context**: Blockchains must track ownership and state. Bitcoin chose UTXO; Ethereum chose Account.

**Answer**:
*   **Concurrency**:
    *   *UTXO*: Transactions specify exact inputs to consume. If Alice sends 1 BTC to Bob and 2 BTC to Charlie using different UTXOs, these transactions are independent and can be verified in parallel.
    *   *Account*: Transactions modify a single account's state and balance. To prevent race conditions, transactions from the same account must be serialized sequentially using a transaction nonce. Parallelization is highly complex and requires dependency graphs (as in Solana's Sealevel engine).
*   **State Space Size**:
    *   *UTXO*: The state database consists only of unspent transaction outputs. Once a UTXO is spent, it can be pruned from the active database.
    *   *Account*: The state database contains accounts, contract code, and contract storage. Storage is cumulative and tends to bloat over time because contract state variables remain active indefinitely unless explicitly deleted (using `selfdestruct` or storage-clearing operations).
*   **Application Design**:
    *   *UTXO*: Transactions are stateless. Designing complex, multi-user stateful applications (like decentralized exchanges) is difficult because multiple transactions attempting to consume the same UTXO will conflict, and only one will succeed.
    *   *Account*: Highly intuitive for stateful execution (smart contracts), as contracts can store global state variables and update them dynamically across multiple invocations.

---

### Question 2: Why does an Optimistic Rollup require a 7-day withdrawal window, whereas a ZK-Rollup allows near-instant withdrawals?
**Context**: Both are Layer 2 scaling solutions, but they use different cryptographic assumptions to secure state transitions.

**Answer**:
*   **Optimistic Rollups (Validity via Dispute)**:
    *   They work on the assumption that the Sequencer submitted valid transaction results to Layer 1.
    *   Because L1 cannot check the validity of every transaction (which would defeat the purpose of scaling), the system relies on **Fraud Proofs**.
    *   To allow watchtowers and validators time to detect fraud, download the batch, simulate the transitions, and submit a dispute to L1, a **dispute challenge window** (typically 7 days) is enforced. Funds cannot be withdrawn to L1 until this window closes.
*   **ZK-Rollups (Validity via Math)**:
    *   Every batch of transactions submitted to L1 is accompanied by a **Zero-Knowledge Validity Proof** (SNARK or STARK).
    *   The L1 smart contract runs a verification algorithm on the proof.
    *   If the proof is mathematically valid, the state transition is guaranteed to be correct. Because correctness is verified *immediately* upon submission, there is no need for a challenge window, allowing instant withdrawals.

---

### Question 3: How does Hyperledger Fabric's Execute-Order-Validate model improve performance and scalability compared to public blockchains?
**Context**: Fabric is a permissioned enterprise ledger.

**Answer**:
*   **Parallel Execution**: In public chains (Order-Execute), transactions are ordered first, and then every node executes them sequentially. In Fabric, transactions are executed (simulated) in parallel by a subset of nodes (Endorsers) before they are ordered.
*   **No Consensus overhead during execution**: The ordering service (consensus engine) only orders read/write sets chronologically. It does not execute code, run smart contracts, or check balances. This separation of concerns significantly increases throughput.
*   **Elimination of Non-Deterministic Execution**: If a transaction execution fails or is non-deterministic (e.g., contains system time checks), it is caught during the endorsement phase and rejected by the client, preventing corrupted state blocks from reaching the ledger.
*   **Privacy**: Because execution happens before ordering, only the endorsing nodes for a specific chaincode need to see the transaction payload. The ordering nodes and other peers only see hashes or read/write sets.

---

### Question 4: What is the "Scalability Trilemma", and how does Sharding address it?
**Context**: A core design challenge in distributed networks.

**Answer**:
*   The trilemma states that a network can only satisfy two of: **Decentralization**, **Security**, and **Scalability**.
*   Traditional public blockchains (like Bitcoin or Ethereum L1) choose Decentralization and Security. Because every node validates every transaction, the throughput is capped by the processing power of a single node.
*   **Sharding** solves this by breaking the network into $K$ separate divisions (shards).
    *   Instead of $N$ nodes verifying all transactions, the nodes are split: $N/K$ nodes verify transactions in Shard 1, $N/K$ nodes in Shard 2, etc.
    *   This allows the network to process transactions in parallel, scaling throughput horizontally with the number of shards.
    *   **Security Risk**: Splitting nodes makes the network vulnerable to a **1% attack** (or single-shard takeover). If an attacker controls a small fraction of the total network validators, they could concentrate all their nodes on a single shard, control $>50\%$ of that shard's consensus, and write fraudulent state changes. Blockchains mitigate this using **Validator Reshuffling** (validators are randomly assigned to shards at short intervals using random beacons).

---

### Question 5: How does a Proof of Stake (PoS) protocol handle the "Nothing-at-Stake" problem?
**Context**: Unlike PoW, producing blocks in PoS requires no physical computational work.

**Answer**:
*   **The Problem**: In the event of a chain fork, a PoS validator can sign blocks on both forks. Since it costs no electricity to sign a block, the validator maximizes their chances of earning transaction fees on whichever fork eventually wins. If all validators act this way, forks never resolve, and the system loses consensus.
*   **The Solution: Slashing**:
    *   PoS protocols require validators to lock up a security deposit (stake).
    *   The protocol defines rules that are cryptographically checkable on-chain. If a validator signs two conflicting block headers at the same block height (double-signing), a monitor node submits this proof to the chain.
    *   The protocol automatically **slashes** the validator, burning their security deposit and removing them from the validator set. This makes voting on multiple forks financially catastrophic.
