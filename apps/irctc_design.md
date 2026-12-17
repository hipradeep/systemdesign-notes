# IRCTC System Design (Ticket Booking System)

This document outlines the system architecture, requirements, and component flows of a railway ticket booking system like IRCTC, based on the provided transcript notes.

---

## 📋 1. Requirements

### 🔹 Functional Requirements
1.  **User Profile**: Create & update profile details (name, email, phone) to manage logins.
2.  **Train Search**: Lookup trains between locations (e.g., *Jabalpur to Pune*) using **Train Number** or **Source/Destination Stations**.
3.  **Get Train Details**: View train names, departure/arrival schedules, and available coach types (AC, Non-AC).
4.  **Get Seat Details**: Inspect layout options (Upper, Lower births) and real-time counts.
5.  **Ticket Booking**: Coordinate concurrent purchases while enforcing strict transactional atomicity & consistency.
6.  **Payment**: Fare calculation driven by coach multipliers tied to booking triggers.
7.  **Booking Cancellation**: Reverses invoices and returns seats seamlessly to availability counters.

### 🔸 Non-Functional Requirements
1.  **Low Latency**: Swift client response times to improve overall user experience.
2.  **High Availability**: Crucial scale metrics demanded by surge traffic spikes (e.g., festive times).
3.  **Strong Consistency**: Critical for transactions to block duplicate ticket allocations.
4.  **High Concurrency**: Able to process multiple streams fighting for remaining stocks.

> [!NOTE]
> **CAP Theorem Design Choices**:
> *   **Train Search Service**: Configured for **High Availability** (stale reads acceptable momentarily).
> *   **Booking Service**: Configured for **Strong Consistency** (Transactional strictness).

---

## 🏗️ 2. Microservices & Data Models

Modular approach designed to separate boundaries utilizing robust architectures.

### 🌐 System Architecture Diagram
```mermaid
graph TD
    Client([Client]) --> Gateway[API Gateway]
    
    Gateway --> Profile[Profile Service]
    Gateway --> Booking[Booking Service]
    Gateway --> Search[Search Service]
    Gateway --> Payment[Payment Service]
    Gateway --> Email[Email Service]
    
    Booking --> Payment
    Booking --> Email

    subgraph ProfileService ["Profile Service"]
        Profile_API[API] --> Auth[Auth Lock]
    end
```

### 🔹 User Profile Service
*   **Goal**: Handles Profile datasets & auth streams.
*   **Key Data**: `User ID`, `Name`, `Email`, `Phone Number`.

#### 🗃️ `users` Table Schema
| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| **`user_id`** | `BIGINT / UUID` | `PRIMARY KEY` | Unique identifier for the user. |
| **`username`** | `VARCHAR(50)` | `UNIQUE`, `NOT NULL` | User's login name. |
| **`password_hash`** | `VARCHAR(255)` | `NOT NULL` | Securely hashed password. |
| **`full_name`** | `VARCHAR(100)` | `NOT NULL` | User's full name. |
| **`email`** | `VARCHAR(100)` | `UNIQUE`, `NOT NULL` | Email address for communication. |
| **`phone_number`** | `VARCHAR(20)` | `UNIQUE`, `NOT NULL` | Mobile number for alerts and verification. |

### 🔹 Train Search Service
*   **Goal**: Queries route logs, times, & structures.
*   **Key Data**: `Train ID`, `Train Name`, `Coaches Count`, `Seats Inventory`.

#### 🗃️ `routes` Table Schema
| Column Name          | Data Type       | Constraints   | Description                                 |
| :------------------- | :-------------- | :------------ | :------------------------------------------ |
| **`route_id`**       | `BIGINT / UUID` | `PRIMARY KEY` | Unique identifier for the route segment.    |
| **`train_id`**       | `BIGINT`        | `FOREIGN KEY` | Reference to the `trains` table.            |
| **`station_id`**     | `BIGINT`        | `FOREIGN KEY` | Reference to the station node.              |
| **`route_order`**    | `INT`           | `NOT NULL`    | Sequence number of the station in the path. |
| **`arrival_time`**   | `TIMESTAMP`     | `NULL`        | Scheduled arrival time at this station.     |
| **`departure_time`** | `TIMESTAMP`     | `NULL`        | Scheduled departure time from this station. |

### 🔹 Booking Service
*   **Goal**: Coordinates invoicing & ledger updates.
*   **Key Data**: `Booking ID`, `Train ID` (FK), `User ID` (FK), `Seat ID` (FK), `Source`, `Destination`.

#### 🗃️ `bookings` Table Schema
| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| **`booking_id`** | `BIGINT / UUID` | `PRIMARY KEY` | Unique identifier for execution invoices. |
| **`train_id`** | `BIGINT` | `FOREIGN KEY` | Reference to the booked train. |
| **`user_id`** | `BIGINT / UUID` | `FOREIGN KEY` | Reference to the buyer (`users`). |
| **`seat_id`** | `BIGINT` | `FOREIGN KEY` | Allocated seat identifier. |
| **`source`** | `VARCHAR(100)` | `NOT NULL` | Boarding station title. |
| **`destination`** | `VARCHAR(100)` | `NOT NULL` | Alighting station title. |
| **`status`** | `VARCHAR(20)` | `DEFAULT 'CONFIRMED'` | Booking status (e.g., Booked, Cancelled). |

#### 🗃️ `seat_mapping` Table Schema (Concurrent/Partial Booking tracker)
| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| **`seat_id`** | `BIGINT` | `PRIMARY KEY` | Unique global seat identifier. |
| **`train_id`** | `BIGINT` | `FOREIGN KEY` | Reference to the train scope. |
| **`coach_id`** | `VARCHAR(10)` | `NOT NULL` | Identification index for the coach (e.g., A1, B1). |
| **`seat_type`** | `VARCHAR(20)` | `NOT NULL` | Seat classification (Upper, Lower, Side). |
| **`booked_segments`** | `TEXT / JSON` | `NULL` | List of station bounds currently reserved for this seat. |

### 🔹 Payment Service
*   **Goal**: Handles transaction processing and verification.
*   **Key Data**: `Transaction ID`, `Booking ID`, `Amount`, `Status`.

### 🔹 Email Service
*   **Goal**: Sends booking confirmations and status updates.
*   **Key Data**: `Email ID`, `User ID`, `Template Type`, `Timestamp`.

### 🗄️ Database Decision
*   **Choice**: **Relational Database** (SQL).
*   **Rationale**: Highly structured tables coupled with transaction-heavy query environments relying safely on **ACID Integrity**.

---

## 🔍 3. Component Deep Dive

### 🚪 1. API Gateway & Authentication
Prevents code duplicacy across services that require verified users.

1.  **Request Submits**: Client fires requests straight to the **API Gateway** (singular entry hub).
2.  **Validation Check**: Gateway queries the **User Profile Service** asynchronously before processing streams downward.
3.  **Traffic Forwarding**: Sends triggers directly inside background service endpoints only if auth responses flag `YES`.

#### 🔗 User Registration Sequence
```mermaid
sequenceDiagram
    participant Client as Client (User)
    participant Gateway as API Gateway
    participant UserSvc as User Profile Service
    participant EmailSvc as Email Service
    participant DB as User DB

    Client->>Gateway: POST /api/v1/users/register
    Note over Client,Gateway: {username, password, full_name, email, phone}
    
    Gateway->>UserSvc: Forward registration request
    
    UserSvc->>UserSvc: Validate input data
    UserSvc->>UserSvc: Check if username/email already exists
    UserSvc->>UserSvc: Hash password (bcrypt)
    
    UserSvc->>DB: INSERT INTO users
    Note over UserSvc,DB: Store user data with is_verified=false
    DB-->>UserSvc: Confirm insert, return user_id
    
    UserSvc->>EmailSvc: Request verification email
    Note over UserSvc,EmailSvc: {user_id, email, verification_token}
    EmailSvc-->>UserSvc: Email sent confirmation
    
    UserSvc-->>Gateway: Return user profile (201 Created)
    Note over UserSvc,Gateway: {user_id, username, email, is_verified: false}
    
    Gateway-->>Client: Registration successful
    Note over Gateway,Client: Please verify your email
```

---

### 🔎 2. Train Search Logic
Tracks segment overlaps across global route logs.

*   **Example Path (Train $T_1$)**: Jabalpur $\rightarrow$ Sagar ($R_1$) $\rightarrow$ Agra ($R_2$) $\rightarrow$ Mathura ($R_3$) $\rightarrow$ Delhi ($R_4$).
*   **Indexing Lookup**: Database triggers check consistent values holding identical `Train ID` matches where the source station reference offset precedes destination bounding indices.

#### 🔗 Train Search Sequence
```mermaid
sequenceDiagram
    participant Client as Client (User)
    participant Gateway as API Gateway
    participant UserSvc as User Profile Service
    participant SearchSvc as Train Search Service
    participant DB as Train DB

    Client->>Gateway: GET /api/v1/trains/search?src=Sagar&dst=Mathura
    
    Gateway->>UserSvc: Validate Auth Token
    UserSvc-->>Gateway: Auth Valid (User Context)
    
    Gateway->>SearchSvc: Forward search request (Src: Sagar, Dst: Mathura)
    
    SearchSvc->>DB: Query Schedules (JOIN Routes)
    Note over SearchSvc,DB: Match Train ID where Src.order < Dst.order
    DB-->>SearchSvc: Return matching trains & timings
    
    SearchSvc-->>Gateway: Return available trains list (200 OK)
    Gateway-->>Client: Display search results
```

---

### 🎟️ 3. Booking Management

#### 🔗 Ticket Booking Sequence
```mermaid
sequenceDiagram
    participant Client as Client (User)
    participant Gateway as API Gateway
    participant UserSvc as User Profile Service
    participant BookingSvc as Booking Service
    participant PaymentSvc as Payment Service
    participant EmailSvc as Email Service
    participant DB as Booking/Inventory DB

    Client->>Gateway: POST /api/v1/booking/book
    Note over Client,Gateway: {train_id, seat_id, src, dst}
    
    Gateway->>UserSvc: Validate Auth Token
    UserSvc-->>Gateway: Auth Valid (User Context)
    
    Gateway->>BookingSvc: Forward Booking Request
    
    BookingSvc->>DB: Check Availability & Place Pessimistic Lock
    Note over BookingSvc,DB: SELECT ... FOR UPDATE (Lock Seat ID)
    DB-->>BookingSvc: Seat Available & Locked
    
    BookingSvc->>PaymentSvc: Request Payment Processing
    PaymentSvc-->>BookingSvc: Payment Successful (Invoice context)
    
    BookingSvc->>DB: INSERT INTO bookings & UPDATE seat_mapping
    Note over BookingSvc,DB: Commit Transaction
    DB-->>BookingSvc: Success
    
    BookingSvc->>EmailSvc: Send Booking Confirmation
    EmailSvc-->>BookingSvc: Email Queued
    
    BookingSvc-->>Gateway: Return Booking Status (201 Created)
    Gateway-->>Client: Display E-Ticket Confirmed
```

#### ⚔️ 1. Concurrent Booking
Happens when multiple users fight for the last physical seat index simultaneously.
*   **Solution**: **Pessimistic Locking**. Force locks specific dataset rows while threads execute reads/writes, blocking racers until updates commit.

#### 📍 2. Partial Booking
Happens when users only ride fractions of total route nodes (e.g., *Sagar to Mathura*).
*   **Mechanism**: Maintain map tracking seating grids mapped interval boundaries.
*   **Auto-Release**: Reaches off-boarding destination buffers instantly trigger node releases returning indices back into stream nodes upstream for next-runners immediately.
