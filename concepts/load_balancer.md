# Load Balancer

## Introduction
A **Load Balancer** is a critical component in distributed systems that distributes incoming network traffic across a group of backend servers, also known as a *server farm* or *server pool*. 

By spreading the work evenly, load balancers improve the responsiveness and availability of applications. They act as the "traffic cop" sitting in front of your servers and routing client requests across all servers capable of fulfilling those requests in a manner that maximizes speed and capacity utilization and ensures that no one server is overworked, which could degrade performance.

## Benefits of Load Balancing
- **Reduced Downtime:** If a server goes down, the load balancer redirects traffic to the remaining online servers.
- **Scalability:** You can add or remove servers on demand without disrupting the service.
- **Redundancy:** Ensures high availability by eliminating single points of failure.
- **Flexibility:** Allows for maintenance on backend servers by taking them out of rotation.
- **Efficiency:** Optimizes resource usage and prevents server overloads.

## How it Works
When a user accesses an application, the request hits the load balancer first. The load balancer then determines which server in the pool is best suited to handle the request based on a configured algorithm and the current health of the servers.

```mermaid
graph LR
    Client1[Client] --> LB(Load Balancer)
    Client2[Client] --> LB
    Client3[Client] --> LB
    LB --> S1[Server 1]
    LB --> S2[Server 2]
    LB --> S3[Server 3]
```

## Load Balancing Algorithms
There are several methods (algorithms) used to decide which server should receive the next request:

### 1. Round Robin
Requests are distributed sequentially to the list of servers.
- **Pros:** Simple to implement.
- **Cons:** Doesn't account for server load or specifications (e.g., one server might be more powerful than another).

### 2. Weighted Round Robin
Similar to Round Robin, but each server is assigned a weight based on its processing capacity. Servers with higher weights receive more requests.
- **Pros:** Accounts for different server capacities.

### 3. Least Connections
The request is sent to the server with the fewest active connections.
- **Pros:** Good for sessions that stay alive for a long time.
- **Cons:** Requires tracking open connections.

### 4. Least Response Time
The load balancer sends requests to the server with the fewest active connections and the lowest average response time.
- **Pros:** Optimized for fastest service.

### 5. IP Hash
The IP address of the client is used to determine which server receives the request.
- **Pros:** Ensures that a client is always directed to the same server (sticky session behavior).

## Types of Load Balancing

### Layer 4 (Transport Layer)
Based on data from network and transport layer protocols (IP, TCP, FTP, UDP).
- **Decision:** Decisions are made based on the destination IP address and ports.
- **Content Inspection:** Does not inspect the actual content of the packet.
- **Speed:** Faster because it requires less computation.

### Layer 7 (Application Layer)
Based on data from application layer protocols (HTTP).
- **Decision:** Decisions can be made based on content like URL, HTTP headers, cookies, etc.
- **Content Inspection:** deep packet inspection.
- **Speed:** Slightly slower/more CPU intensive than Layer 4 but much more flexible.

## Key Features

### Health Checks
Load balancers regularly check the health of backend servers. If a server fails a health check (e.g., doesn't respond to a ping or an HTTP request), the load balancer removes it from the pool of available servers until it passes the check again.

### Sticky Sessions (Session Persistence)
Ensures that a user's session is always routed to the same server for the duration of the session. This is important for applications that store session state locally on the server (though storing state in a shared cache like Redis is generally preferred).

### SSL Termination
The load balancer handles the SSL encryption/decryption workload, offloading this CPU-intensive task from the backend servers. This simplifies certificate management as you only need to install the certificate on the load balancer.
