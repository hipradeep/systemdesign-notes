# Quick Commerce System Design (Blinkit, Zepto, Swiggy Instamart, BB Now)

This document outlines the system architecture, requirements, and component flows of a quick-commerce (10-minute delivery) platform, based on the transcript nodes provided.

---

## 📋 1. Requirements

### 🔹 Functional Requirements
1. **User Profile**: Create & update user profiles, manage usernames, emails, phone numbers, and delivery locations.
2. **Show Products/Feed**: Render items based on the user's nearest stores/dark stores.
3. **Search & Browse**: Keywords-based search using product name or category with wildcards and fuzzy/wildcard-matching capabilities and auto-completion.
4. **Add to Cart & Checkout**: Manage batches of items to process them in a single batch with support for checkouts.
5. **Inventory Management Service**: Monitor live stocks to update items and update amounts when an item gets sold.
6. **Place Order**: Handle payment verification services and interface with updates on payments.
7. **Live Order Tracking Service**: Real-time status tracker supported over websockets.
8. **Ride Allocation Delivery Service**: Match appropriate delivery rider/drivers close to the user and stores.
9. **Support (Queries)**: Interface or Guidance center for order issues.

### 🔸 Non-Functional Requirements
1. **Low Latency**: Speed requirements are extremely high (ideally < 100ms response time for feed updates/search).
2. **High Availability**: Load handling during peak festive seasons.
3. **Consistency vs Availability (CAP Theorem)**:
   - System relies on making critical flows (e.g., inventory management) strictly consistent, while feed/view-dependent streams can rely on high availability.
4. **Scalability**: Scaling systems up/down according to traffic/seasonalities.
5. **Strong Concurrency Control**: Locking mechanism (Pessimistic concurrency) on final items left in warehouses to strictly prevent overselling.

---

## 🏗️ 2. Microservices Architecture

To meet our high scalability requirements, we implement a **Microservices Architecture**.

- **User Profile Service**: Validations & Auth context.
- **Location Service**: Identifies region chunks and nearest grids.
- **Cart Service**: Maintains and persistent user backlogs for purchases.
- **Live Order Tracking**: Connects websocket clients for statuses.
- **Inventory Service**: Handles live stocks.
- **Payment Service**: Validates transactions.
- **Ride Allocation & Delivery**: Rider matching engines.
- **Support Service**: Ticket resolution routing streams.

---

## 🔍 3. Component Deep Dive

### 📍 Location & Recommendation Flow

Recommendations are based on **User Location** and **Frequently Accessed Products**.

1. **User Request**: Sends coordinates (Lat/Long) up to the Gateway.
2. **Pre-flight Auth**: Gateways validate with User Profile Service.
3. **Grid Mapping**: Location Service interacts with libraries like **Google S2** or **GeoHash** making grid divisions of the world cells.
4. **Consolidate Lists**: Cell ID (e.g., `Grid 5`) forwards requests to an **Inventory node distributed via Consistent Hashing** which loads regional files/items and renders to users.

```mermaid
graph TD
    User([User]) -->|Location Lat/Long| Gateway[API Gateway]
    Gateway -->|Auth Check| Auth[User Profile Service]
    Auth -->|Yes/No| Gateway
    Gateway -->|Authenticated Request| Location[Location Service]
    Location -->|Lat/Long| GoogleS2[Google S2 / GeoHash]
    GoogleS2 -->|Grid ID / Cell ID| Location
    Location -->|Cell ID| Inventory[Inventory Service]
    Inventory -->|Find stores in Cell| S3[Consistent Hashing Server S3]
    S3 -->|List of products in Grid| Inventory
    Inventory -->|Filters & Aggregations| Gateway
    Gateway -->|Recommended Products| User
```

---

### 🔎 Search Service with ElasticSearch

Parameters use **Product Names** & **Categories** indexing to maintain fuzzy & auto-suggestions.

1. **ElasticSearch Cluster**: Serves keyword analysis since lists do not manage transactional sources directly.
2. **Current Stock Checks**: Elastic search feeds into lists to avoid direct outputs without validating against an inventory cache node.
3. **ElasticSearch Sinker Pipeline (Producers/Consumers)**:
    - **Producer**: Store Management Dashboard streams new item entries into a **Kafka Queue**.
    - **Consumer**: Inventory listens and logs updates to ElasticSearch nodes accordingly.

```mermaid
graph TD
    User([User]) -->|Search Query| Gateway[API Gateway]
    Gateway -->|Authenticated Request| Search[Search Service]
    Search -->|Lat/Long| Location[Location Service]
    Location -->|Grid ID| Search
    Search -->|Query| ElasticSearch[ElasticSearch Cluster]
    ElasticSearch -->|List of matches| Search
    Search -->|Check Stock| Inventory[Inventory Service]
    Inventory -->|Check Stock in Server S4| DB_S4[(Database S4)]
    DB_S4 -->|Current Stock| Inventory
    Inventory -->|Aggregated List| Search
    Search -->|Filtered & Sorted Results| Gateway
    Gateway -->|Search Results| User

    %% Syncing ElasticSearch
    StoreMgmt[Store Management System] -->|New Product Update| Kafka1[Kafka Queue]
    Kafka1 -->|Consumer| Inventory
    Inventory -->|Product MetaData| ElasticSearch
```

---

### 🛒 Cart Service Design

Required to handle persistent carts across devices or downtime backups.

- **Storage Decisions**:
    - **Redis Cluster**: Operates quick access feed reads/writes.
    - **NoSQL (Cassandra / DynamoDB)**: High persistent streams solving scaling rates reaching up to 2 million daily sync-backs.

1. **Safety Trigger Check**: Pre-purchase Checkouts query back into **Inventory sets** with live counters to prevent stale cache purchases.
2. **Sync-back removals**: Inventory services stream failures/out-of-stock events back to Kafka streams, forcing Carts node sinks to auto-drain outdated cart backlogs.

```mermaid
graph TD
    User([User]) -->|Add to Cart| Gateway[API Gateway]
    Gateway -->|Authenticated Request| Cart[Cart Service]
    Cart -->|Permanent Backup| NoSQL[(Cassandra / DynamoDB)]
    Cart -->|Quick Cache Feed| Redis[(Redis Cluster)]
    User -->|Checkout Trigger| Gateway
    Gateway -->|Checkout| Cart
    Cart -->|Validate Stock| Inventory[Inventory Service]
    Inventory -->|Check Real-time Stock| DB_S4[(Database S4)]
    DB_S4 -->|Stock Available| Inventory
    Inventory -->|Yes/No| Cart
    Cart -->|Proceed to Invoice| Order[Order Service]
```

---

### 📦 Order & Store service updates *(Partial)*

1. **Checkout Event Lock**: Pessimistic concurrency methods used inside specific inventory indices (e.g., matching low static variables indices to block multiple buyers mapping the single remaining item stock rates).
2. **Kafka Syncing streams**: Placed Orders trigger events into topics which sync straight to Store-management clients or Drivers for immediate response logs.

> [!WARNING]
> The remainder of the detailed architecture setup regarding Live Rider Allocation & Web-sockets mapping was truncated in the transcript record provided.
