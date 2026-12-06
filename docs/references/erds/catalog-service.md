```mermaid
erDiagram

  "categories" {
    String id "🗝️"
    String name_en 
    String name_vi 
    Int sort_order 
    Boolean is_active 
    DateTime created_at 
    DateTime updated_at 
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
    }
  

  "products" {
    String id "🗝️"
    String category_id 
    String name_en 
    String name_vi 
    String description_en "❓"
    String description_vi "❓"
    Int base_price_vnd 
    String image_path "❓"
    Boolean is_available 
    Int stock_qty "❓"
    Int version 
    Int sort_order 
    DateTime created_at 
    DateTime updated_at 
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
    }
  

  "product_sizes" {
    String product_id 
    String size "🗝️"
    Int price_delta_vnd 
    }
  

  "toppings" {
    String id "🗝️"
    String name_en 
    String name_vi 
    Int price_vnd 
    Boolean is_available 
    DateTime created_at 
    DateTime updated_at 
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
    }
  

  "product_toppings" {
    String product_id 
    String topping_id 
    }
  

  "stock_reservations" {
    String order_id 
    String product_id 
    Int qty 
    String status 
    DateTime created_at 
    DateTime updated_at 
    }
  
    "products" }o--|| "categories" : "category"
    "product_sizes" }o--|| "products" : "product"
    "product_toppings" }o--|| "products" : "product"
    "product_toppings" }o--|| "toppings" : "topping"
    "stock_reservations" }o--|| "products" : "product"
```
