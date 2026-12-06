```mermaid
erDiagram

  "users" {
    String id "🗝️"
    String email 
    String password_hash "❓"
    String firebase_uid "❓"
    String full_name 
    String role 
    String preferred_locale 
    Boolean is_locked 
    DateTime locked_until "❓"
    String lock_reason "❓"
    DateTime last_login_at "❓"
    DateTime created_at 
    DateTime updated_at 
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
    }
  

  "sessions" {
    String id "🗝️"
    String user_id 
    String refresh_token_hash 
    DateTime expires_at 
    DateTime last_used_at 
    DateTime created_at 
    }
  
    "users" |o--|o "users" : "deletedBy"
    "sessions" }o--|| "users" : "user"
```
