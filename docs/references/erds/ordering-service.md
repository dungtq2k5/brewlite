```mermaid
erDiagram

  "orders" {
    String id "🗝️"
    BigInt order_no 
    String user_id 
    String status 
    Int subtotal_vnd 
    Int promo_discount_vnd 
    Int points_redeemed 
    Int points_discount_vnd 
    Int total_vnd 
    String promotion_id "❓"
    String promo_code "❓"
    String note "❓"
    String idempotency_key 
    String request_hash 
    String current_payment_id "❓"
    DateTime expires_at 
    DateTime paid_at "❓"
    DateTime cancelled_at "❓"
    String cancel_reason "❓"
    String cancel_note "❓"
    String refund_status 
    Int points_earned 
    DateTime created_at 
    DateTime updated_at 
    }
  

  "promotions" {
    String id "🗝️"
    String code 
    String description "❓"
    String discount_type 
    Int discount_value 
    Int max_discount_vnd "❓"
    Int min_subtotal_vnd 
    DateTime starts_at 
    DateTime ends_at 
    Int max_uses "❓"
    Int used_count 
    Int per_user_limit "❓"
    Boolean is_active 
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
    DateTime created_at 
    DateTime updated_at 
    }
  

  "loyalty_accounts" {
    String user_id "🗝️"
    Int balance 
    Int lifetime_earned 
    DateTime created_at 
    DateTime updated_at 
    }
  

  "loyalty_transactions" {
    String id "🗝️"
    String user_id 
    String order_id 
    String kind 
    Int points 
    DateTime created_at 
    }
  

  "order_items" {
    String id "🗝️"
    String order_id 
    Int line_no 
    String product_id 
    String product_name_en 
    String product_name_vi 
    String size 
    Int base_price_vnd 
    Int size_delta_vnd 
    Json toppings 
    Int unit_price_vnd 
    Int qty 
    Int line_total_vnd 
    }
  

  "order_status_history" {
    String id "🗝️"
    String order_id 
    String from_status "❓"
    String to_status 
    String actor_type 
    String actor_user_id "❓"
    String note "❓"
    DateTime created_at 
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
  
    "orders" }o--|o "promotions" : "promotion"
    "loyalty_transactions" }o--|| "orders" : "order"
    "order_items" }o--|| "orders" : "order"
    "order_status_history" }o--|| "orders" : "order"
```
