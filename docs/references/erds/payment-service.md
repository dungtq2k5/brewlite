```mermaid
erDiagram

  "payments" {
    String id "🗝️"
    String order_id 
    String user_id 
    Int amount_vnd 
    String provider 
    String status 
    String method "❓"
    String idempotency_key 
    String request_hash 
    String stripe_checkout_session_id "❓"
    String stripe_payment_intent_id "❓"
    String failure_reason "❓"
    DateTime expires_at "❓"
    DateTime succeeded_at "❓"
    DateTime created_at 
    DateTime updated_at 
    }
  

  "outbox_events" {
    String id "🗝️"
    String subject 
    Json payload 
    String aggregate_id 
    String request_id "❓"
    DateTime created_at 
    DateTime published_at "❓"
    Int attempts 
    String last_error "❓"
    }
  

  "refunds" {
    String id "🗝️"
    String payment_id 
    String order_id 
    Int amount_vnd 
    String reason 
    String status 
    String stripe_refund_id "❓"
    DateTime created_at 
    DateTime updated_at 
    }
  

  "stripe_events" {
    String id "🗝️"
    String type 
    DateTime received_at 
    }
  
    "refunds" |o--|| "payments" : "payment"
```
