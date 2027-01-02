export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      account_lookup_attempts: {
        Row: {
          created_at: string
          found: boolean
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          found: boolean
          id?: never
          user_id: string
        }
        Update: {
          created_at?: string
          found?: boolean
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      account_notifications: {
        Row: {
          actor_id: string | null
          booking_id: string | null
          calendar_request_id: string | null
          comment_id: string | null
          created_at: string
          deal_id: string | null
          dedupe_key: string | null
          email_state: string | null
          emailed_at: string | null
          event_id: string | null
          folder_id: string | null
          id: string
          item_count: number | null
          kind: string
          note_id: string | null
          offer_id: string | null
          read_at: string | null
          section: string | null
          share_level: string | null
          space_id: string | null
          task_id: string | null
          task_kind: string | null
          user_id: string
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          booking_id?: string | null
          calendar_request_id?: string | null
          comment_id?: string | null
          created_at?: string
          deal_id?: string | null
          dedupe_key?: string | null
          email_state?: string | null
          emailed_at?: string | null
          event_id?: string | null
          folder_id?: string | null
          id?: string
          item_count?: number | null
          kind: string
          note_id?: string | null
          offer_id?: string | null
          read_at?: string | null
          section?: string | null
          share_level?: string | null
          space_id?: string | null
          task_id?: string | null
          task_kind?: string | null
          user_id: string
          worker_id?: string | null
        }
        Update: {
          actor_id?: string | null
          booking_id?: string | null
          calendar_request_id?: string | null
          comment_id?: string | null
          created_at?: string
          deal_id?: string | null
          dedupe_key?: string | null
          email_state?: string | null
          emailed_at?: string | null
          event_id?: string | null
          folder_id?: string | null
          id?: string
          item_count?: number | null
          kind?: string
          note_id?: string | null
          offer_id?: string | null
          read_at?: string | null
          section?: string | null
          share_level?: string | null
          space_id?: string | null
          task_id?: string | null
          task_kind?: string | null
          user_id?: string
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_notifications_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_notifications_calendar_request_id_fkey"
            columns: ["calendar_request_id"]
            isOneToOne: false
            referencedRelation: "calendar_share_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_notifications_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_notifications_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_notifications_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "note_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_notifications_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
        ]
      }
      achievements: {
        Row: {
          condition: NonNullable<Json>
          created_at: string
          description: NonNullable<Json>
          icon: string
          key: string
          name: NonNullable<Json>
          position: number
        }
        ComputedFields: never
        Insert: {
          condition: NonNullable<Json>
          created_at?: string
          description: NonNullable<Json>
          icon: string
          key: string
          name: NonNullable<Json>
          position?: number
        }
        Update: {
          condition?: NonNullable<Json>
          created_at?: string
          description?: NonNullable<Json>
          icon?: string
          key?: string
          name?: NonNullable<Json>
          position?: number
        }
        Relationships: []
      }
      activity_log: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          mcp_grant_id: string | null
          object_id: string | null
          object_kind: string
          space_id: string
          summary: NonNullable<Json>
          verb: string
          via: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          mcp_grant_id?: string | null
          object_id?: string | null
          object_kind: string
          space_id: string
          summary?: NonNullable<Json>
          verb: string
          via?: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          mcp_grant_id?: string | null
          object_id?: string | null
          object_kind?: string
          space_id?: string
          summary?: NonNullable<Json>
          verb?: string
          via?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_mcp_grant_id_fkey"
            columns: ["mcp_grant_id"]
            isOneToOne: false
            referencedRelation: "mcp_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_audit: {
        Row: {
          browser: string | null
          created_at: string
          detail: Json | null
          id: number
          ip_hash: string | null
          ip_prefix: string | null
          kind: Database["public"]["Enums"]["admin_audit_kind"]
          target: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          browser?: string | null
          created_at?: string
          detail?: Json | null
          id?: never
          ip_hash?: string | null
          ip_prefix?: string | null
          kind: Database["public"]["Enums"]["admin_audit_kind"]
          target: string
          user_id?: string | null
        }
        Update: {
          browser?: string | null
          created_at?: string
          detail?: Json | null
          id?: never
          ip_hash?: string | null
          ip_prefix?: string | null
          kind?: Database["public"]["Enums"]["admin_audit_kind"]
          target?: string
          user_id?: string | null
        }
        Relationships: []
      }
      admin_dashboard_layouts: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          items: Json | null
          name: string | null
          position: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          items?: Json | null
          name?: string | null
          position?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          items?: Json | null
          name?: string | null
          position?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_digest_sends: {
        Row: {
          created_at: string
          day: string
          provider_id: string | null
          scheduled_for: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          provider_id?: string | null
          scheduled_for?: string | null
          status: string
          user_id: string
        }
        Update: {
          created_at?: string
          day?: string
          provider_id?: string | null
          scheduled_for?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_health_issues: {
        Row: {
          first_seen_at: string
          id: string
          last_reported_at: string | null
          snoozed_until: string | null
        }
        ComputedFields: never
        Insert: {
          first_seen_at?: string
          id: string
          last_reported_at?: string | null
          snoozed_until?: string | null
        }
        Update: {
          first_seen_at?: string
          id?: string
          last_reported_at?: string | null
          snoozed_until?: string | null
        }
        Relationships: []
      }
      admin_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          created_by: string | null
          email: string | null
          expires_at: string
          id: string
          level: string
          note: string | null
          revoked_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          expires_at?: string
          id?: string
          level?: string
          note?: string | null
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          expires_at?: string
          id?: string
          level?: string
          note?: string | null
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: []
      }
      admin_login_attempts: {
        Row: {
          created_at: string
          email_hash: string | null
          id: number
          ip_hash: string
          stage: string
          success: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_hash?: string | null
          id?: never
          ip_hash: string
          stage: string
          success: boolean
        }
        Update: {
          created_at?: string
          email_hash?: string | null
          id?: never
          ip_hash?: string
          stage?: string
          success?: boolean
        }
        Relationships: []
      }
      admin_notify_prefs: {
        Row: {
          digest_enabled: boolean
          digest_hour: number
          digest_only_news: boolean
          digest_time_zone: string | null
          peer_changes: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          digest_enabled?: boolean
          digest_hour?: number
          digest_only_news?: boolean
          digest_time_zone?: string | null
          peer_changes?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          digest_enabled?: boolean
          digest_hour?: number
          digest_only_news?: boolean
          digest_time_zone?: string | null
          peer_changes?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_sessions: {
        Row: {
          ended_at: string | null
          last_seen_at: string
          session_id: string
          started_at: string
          trusted_device_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ended_at?: string | null
          last_seen_at?: string
          session_id: string
          started_at: string
          trusted_device_id?: string | null
          user_id: string
        }
        Update: {
          ended_at?: string | null
          last_seen_at?: string
          session_id?: string
          started_at?: string
          trusted_device_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_sessions_trusted_device_id_fkey"
            columns: ["trusted_device_id"]
            isOneToOne: false
            referencedRelation: "admin_trusted_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_trusted_devices: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          ip_hash: string | null
          label: string | null
          last_used_at: string | null
          revoked_at: string | null
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          ip_hash?: string | null
          label?: string | null
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          ip_hash?: string | null
          label?: string | null
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          batch: boolean
          cache_read_tokens: number
          cache_write_tokens: number
          conversation_id: string | null
          cost_usd: number
          created_at: string
          duration_ms: number | null
          error: string | null
          id: string
          input_tokens: number
          message_id: string | null
          model: string
          output_tokens: number
          purpose: string
          routed_from: string | null
          space_id: string | null
          success: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          batch?: boolean
          cache_read_tokens?: number
          cache_write_tokens?: number
          conversation_id?: string | null
          cost_usd?: number
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          input_tokens?: number
          message_id?: string | null
          model: string
          output_tokens?: number
          purpose: string
          routed_from?: string | null
          space_id?: string | null
          success?: boolean
          user_id: string
        }
        Update: {
          batch?: boolean
          cache_read_tokens?: number
          cache_write_tokens?: number
          conversation_id?: string | null
          cost_usd?: number
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          input_tokens?: number
          message_id?: string | null
          model?: string
          output_tokens?: number
          purpose?: string
          routed_from?: string | null
          space_id?: string | null
          success?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_conversation_id_fkey"
            columns: ["conversation_id", "user_id"]
            isOneToOne: false
            referencedRelation: "jarvis_conversations"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      ai_usage_retired: {
        Row: {
          cost_usd: number
          created_at: string
          usage_id: string
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number
          created_at: string
          usage_id: string
        }
        Update: {
          cost_usd?: number
          created_at?: string
          usage_id?: string
        }
        Relationships: []
      }
      ai_user_caps: {
        Row: {
          blocked: boolean
          cap_usd: number | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked?: boolean
          cap_usd?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          blocked?: boolean
          cap_usd?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      analytics_event_catalog: {
        Row: {
          active: boolean
          event: string
          section: string
        }
        ComputedFields: never
        Insert: {
          active: boolean
          event: string
          section: string
        }
        Update: {
          active?: boolean
          event?: string
          section?: string
        }
        Relationships: []
      }
      analytics_events: {
        Row: {
          created_at: string
          device: string | null
          event: string
          game_mode: string | null
          id: number
          locale: string | null
          owner_id: string | null
          plan_key: string | null
          props: NonNullable<Json>
          session_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device?: string | null
          event: string
          game_mode?: string | null
          id?: never
          locale?: string | null
          owner_id?: string | null
          plan_key?: string | null
          props?: NonNullable<Json>
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          device?: string | null
          event?: string
          game_mode?: string | null
          id?: never
          locale?: string | null
          owner_id?: string | null
          plan_key?: string | null
          props?: NonNullable<Json>
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "analytics_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "app_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_rate_limits: {
        Row: {
          used: number
          user_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          used?: number
          user_id: string
          window_start: string
        }
        Update: {
          used?: number
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      app_sessions: {
        Row: {
          browser: string
          device: string
          id: string
          last_seen_at: string
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          browser?: string
          device?: string
          id?: string
          last_seen_at?: string
          started_at?: string
          user_id: string
        }
        Update: {
          browser?: string
          device?: string
          id?: string
          last_seen_at?: string
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      attachments: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          extracted_text: string | null
          file_name: string
          id: string
          mime_type: string
          size_bytes: number
          storage_path: string
          summary: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          extracted_text?: string | null
          file_name: string
          id?: string
          mime_type: string
          size_bytes: number
          storage_path: string
          summary?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          extracted_text?: string | null
          file_name?: string
          id?: string
          mime_type?: string
          size_bytes?: number
          storage_path?: string
          summary?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      availability_overrides: {
        Row: {
          created_at: string
          date: string
          end_time: string | null
          id: string
          profile_id: string
          space_id: string
          start_time: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          end_time?: string | null
          id?: string
          profile_id: string
          space_id: string
          start_time?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          date?: string
          end_time?: string | null
          id?: string
          profile_id?: string
          space_id?: string
          start_time?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_overrides_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "scheduler_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      availability_rules: {
        Row: {
          created_at: string
          end_time: string
          event_type_id: string | null
          id: string
          profile_id: string
          space_id: string
          start_time: string
          user_id: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time: string
          event_type_id?: string | null
          id?: string
          profile_id: string
          space_id: string
          start_time: string
          user_id: string
          weekday: number
        }
        Update: {
          created_at?: string
          end_time?: string
          event_type_id?: string | null
          id?: string
          profile_id?: string
          space_id?: string
          start_time?: string
          user_id?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "availability_rules_event_type_id_fkey"
            columns: ["event_type_id"]
            isOneToOne: false
            referencedRelation: "event_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_rules_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "scheduler_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_alerts: {
        Row: {
          amount: number | null
          billing: string | null
          created_at: string
          currency: string | null
          id: string
          kind: string
          notified_at: string | null
          plan_key: string | null
          ref: string
          stripe_mode: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          billing?: string | null
          created_at?: string
          currency?: string | null
          id?: string
          kind: string
          notified_at?: string | null
          plan_key?: string | null
          ref: string
          stripe_mode: string
          user_id: string
        }
        Update: {
          amount?: number | null
          billing?: string | null
          created_at?: string
          currency?: string | null
          id?: string
          kind?: string
          notified_at?: string | null
          plan_key?: string | null
          ref?: string
          stripe_mode?: string
          user_id?: string
        }
        Relationships: []
      }
      billing_customers: {
        Row: {
          created_at: string
          id: string
          stripe_customer_id: string
          stripe_mode: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          stripe_customer_id: string
          stripe_mode?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          stripe_customer_id?: string
          stripe_mode?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      billing_profiles: {
        Row: {
          city: string | null
          company_reg_no: string | null
          country: string
          created_at: string
          email: string | null
          name: string
          postal_code: string | null
          street: string | null
          updated_at: string
          user_id: string
          vat_no: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          company_reg_no?: string | null
          country?: string
          created_at?: string
          email?: string | null
          name: string
          postal_code?: string | null
          street?: string | null
          updated_at?: string
          user_id: string
          vat_no?: string | null
        }
        Update: {
          city?: string | null
          company_reg_no?: string | null
          country?: string
          created_at?: string
          email?: string | null
          name?: string
          postal_code?: string | null
          street?: string | null
          updated_at?: string
          user_id?: string
          vat_no?: string | null
        }
        Relationships: []
      }
      bookings: {
        Row: {
          answers: NonNullable<Json>
          calendar_event_id: string | null
          cancel_reason: string | null
          cancelled_by: string | null
          client_hash: string | null
          confirmed_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          ends_at: string
          event_type_id: string | null
          google_meet_link: string | null
          guest_company: string | null
          guest_email: string | null
          guest_name: string | null
          guest_phone: string | null
          guest_time_zone: string | null
          hold_expires_at: string | null
          host_user_id: string | null
          id: string
          link_task_id: string | null
          locale: string
          manage_token_hash: string | null
          meeting_link: string | null
          no_show_at: string | null
          reminder_ids: NonNullable<Json>
          reschedule_count: number
          rescheduled_at: string | null
          source: string
          space_id: string
          starts_at: string
          status: string
          survey_dismissed_at: string | null
          updated_at: string
          video_room: string | null
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          calendar_event_id?: string | null
          cancel_reason?: string | null
          cancelled_by?: string | null
          client_hash?: string | null
          confirmed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          ends_at: string
          event_type_id?: string | null
          google_meet_link?: string | null
          guest_company?: string | null
          guest_email?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          guest_time_zone?: string | null
          hold_expires_at?: string | null
          host_user_id?: string | null
          id?: string
          link_task_id?: string | null
          locale?: string
          manage_token_hash?: string | null
          meeting_link?: string | null
          no_show_at?: string | null
          reminder_ids?: NonNullable<Json>
          reschedule_count?: number
          rescheduled_at?: string | null
          source?: string
          space_id: string
          starts_at: string
          status?: string
          survey_dismissed_at?: string | null
          updated_at?: string
          video_room?: string | null
        }
        Update: {
          answers?: NonNullable<Json>
          calendar_event_id?: string | null
          cancel_reason?: string | null
          cancelled_by?: string | null
          client_hash?: string | null
          confirmed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          ends_at?: string
          event_type_id?: string | null
          google_meet_link?: string | null
          guest_company?: string | null
          guest_email?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          guest_time_zone?: string | null
          hold_expires_at?: string | null
          host_user_id?: string | null
          id?: string
          link_task_id?: string | null
          locale?: string
          manage_token_hash?: string | null
          meeting_link?: string | null
          no_show_at?: string | null
          reminder_ids?: NonNullable<Json>
          reschedule_count?: number
          rescheduled_at?: string | null
          source?: string
          space_id?: string
          starts_at?: string
          status?: string
          survey_dismissed_at?: string | null
          updated_at?: string
          video_room?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bookings_calendar_event_id_fkey"
            columns: ["calendar_event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_event_type_id_fkey"
            columns: ["event_type_id"]
            isOneToOne: false
            referencedRelation: "event_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_link_task_id_fkey"
            columns: ["link_task_id"]
            isOneToOne: false
            referencedRelation: "crm_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      bug_report_uploads: {
        Row: {
          created_at: string
          id: string
          ip_hash: string | null
          mime: string
          name: string
          path: string
          report_id: string | null
          size: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ip_hash?: string | null
          mime: string
          name: string
          path: string
          report_id?: string | null
          size: number
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          ip_hash?: string | null
          mime?: string
          name?: string
          path?: string
          report_id?: string | null
          size?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bug_report_uploads_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      bug_reports: {
        Row: {
          app_version: string | null
          attachments: NonNullable<Json>
          browser: string | null
          console_errors: NonNullable<Json>
          contact_email: string | null
          created_at: string
          description: string | null
          device: string | null
          error_code: string | null
          error_digest: string | null
          error_message: string | null
          expected: string | null
          fixed_notified_at: string | null
          id: string
          ip_hash: string | null
          kind: string
          locale: string | null
          page: string
          screenshot_path: string | null
          source: string
          status: string
          updated_at: string
          user_id: string | null
          viewport: string | null
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          attachments?: NonNullable<Json>
          browser?: string | null
          console_errors?: NonNullable<Json>
          contact_email?: string | null
          created_at?: string
          description?: string | null
          device?: string | null
          error_code?: string | null
          error_digest?: string | null
          error_message?: string | null
          expected?: string | null
          fixed_notified_at?: string | null
          id?: string
          ip_hash?: string | null
          kind?: string
          locale?: string | null
          page: string
          screenshot_path?: string | null
          source?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          viewport?: string | null
        }
        Update: {
          app_version?: string | null
          attachments?: NonNullable<Json>
          browser?: string | null
          console_errors?: NonNullable<Json>
          contact_email?: string | null
          created_at?: string
          description?: string | null
          device?: string | null
          error_code?: string | null
          error_digest?: string | null
          error_message?: string | null
          expected?: string | null
          fixed_notified_at?: string | null
          id?: string
          ip_hash?: string | null
          kind?: string
          locale?: string | null
          page?: string
          screenshot_path?: string | null
          source?: string
          status?: string
          updated_at?: string
          user_id?: string | null
          viewport?: string | null
        }
        Relationships: []
      }
      calendar_connection_calendars: {
        Row: {
          can_write: boolean
          channel_expires_at: string | null
          channel_id: string | null
          channel_resource_id: string | null
          channel_token_hash: string | null
          connection_id: string
          created_at: string
          external_id: string
          id: string
          is_primary: boolean
          last_error: string | null
          name: string
          private_default: boolean
          read: boolean
          sync_state: string | null
          synced_at: string | null
          updated_at: string
          user_id: string
          write: boolean
        }
        ComputedFields: never
        Insert: {
          can_write?: boolean
          channel_expires_at?: string | null
          channel_id?: string | null
          channel_resource_id?: string | null
          channel_token_hash?: string | null
          connection_id: string
          created_at?: string
          external_id: string
          id?: string
          is_primary?: boolean
          last_error?: string | null
          name: string
          private_default?: boolean
          read?: boolean
          sync_state?: string | null
          synced_at?: string | null
          updated_at?: string
          user_id: string
          write?: boolean
        }
        Update: {
          can_write?: boolean
          channel_expires_at?: string | null
          channel_id?: string | null
          channel_resource_id?: string | null
          channel_token_hash?: string | null
          connection_id?: string
          created_at?: string
          external_id?: string
          id?: string
          is_primary?: boolean
          last_error?: string | null
          name?: string
          private_default?: boolean
          read?: boolean
          sync_state?: string | null
          synced_at?: string | null
          updated_at?: string
          user_id?: string
          write?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "calendar_connection_calendars_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "calendar_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_connections: {
        Row: {
          account_label: string | null
          created_at: string
          id: string
          last_error: string | null
          last_synced_at: string | null
          provider: string
          secret_cipher: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_label?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          provider: string
          secret_cipher: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_label?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          last_synced_at?: string | null
          provider?: string
          secret_cipher?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_event_attendees: {
        Row: {
          created_at: string
          event_id: string
          invited_by: string | null
          responded_at: string | null
          space_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          invited_by?: string | null
          responded_at?: string | null
          space_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          invited_by?: string | null
          responded_at?: string | null
          space_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_event_attendees_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          actor_id: string | null
          all_day: boolean
          calendar_owner_id: string | null
          contact_id: string | null
          created_at: string
          created_via: string
          created_via_client: string | null
          deal_id: string | null
          description: string | null
          ends_at: string | null
          id: string
          is_demo: boolean
          kind: Database["public"]["Enums"]["calendar_event_kind"]
          location: string | null
          private: boolean
          source: string
          starts_at: string
          task_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          all_day?: boolean
          calendar_owner_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          deal_id?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string
          is_demo?: boolean
          kind?: Database["public"]["Enums"]["calendar_event_kind"]
          location?: string | null
          private?: boolean
          source?: string
          starts_at: string
          task_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          all_day?: boolean
          calendar_owner_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          deal_id?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string
          is_demo?: boolean
          kind?: Database["public"]["Enums"]["calendar_event_kind"]
          location?: string | null
          private?: boolean
          source?: string
          starts_at?: string
          task_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_contact_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "calendar_events_contact_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "calendar_events_deal_id_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "calendar_events_task_id_fkey"
            columns: ["task_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      calendar_external_links: {
        Row: {
          calendar_id: string
          conflict_at: string | null
          conflict_winner: string | null
          connection_id: string
          created_at: string
          etag: string | null
          event_id: string
          external_id: string
          external_updated_at: string | null
          origin: string
          recurring_id: string | null
          synced_at: string | null
          transparent: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calendar_id: string
          conflict_at?: string | null
          conflict_winner?: string | null
          connection_id: string
          created_at?: string
          etag?: string | null
          event_id: string
          external_id: string
          external_updated_at?: string | null
          origin: string
          recurring_id?: string | null
          synced_at?: string | null
          transparent?: boolean
          user_id: string
        }
        Update: {
          calendar_id?: string
          conflict_at?: string | null
          conflict_winner?: string | null
          connection_id?: string
          created_at?: string
          etag?: string | null
          event_id?: string
          external_id?: string
          external_updated_at?: string | null
          origin?: string
          recurring_id?: string | null
          synced_at?: string | null
          transparent?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_external_links_calendar_id_fkey"
            columns: ["calendar_id"]
            isOneToOne: false
            referencedRelation: "calendar_connection_calendars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_external_links_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "calendar_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_external_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "calendar_events"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_feed_tokens: {
        Row: {
          created_at: string
          last_used_at: string | null
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_used_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          last_used_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_share_requests: {
        Row: {
          approved_level: string | null
          created_at: string
          id: string
          level: string
          message: string | null
          responded_at: string | null
          space_id: string
          status: string
          to_user_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_level?: string | null
          created_at?: string
          id?: string
          level: string
          message?: string | null
          responded_at?: string | null
          space_id: string
          status?: string
          to_user_id: string
          user_id: string
        }
        Update: {
          approved_level?: string | null
          created_at?: string
          id?: string
          level?: string
          message?: string | null
          responded_at?: string | null
          space_id?: string
          status?: string
          to_user_id?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_shares: {
        Row: {
          calendars: string[]
          created_at: string
          group_id: string | null
          id: string
          level: string
          space_id: string
          target_kind: string
          target_user_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calendars?: string[]
          created_at?: string
          group_id?: string | null
          id?: string
          level: string
          space_id: string
          target_kind: string
          target_user_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          calendars?: string[]
          created_at?: string
          group_id?: string | null
          id?: string
          level?: string
          space_id?: string
          target_kind?: string
          target_user_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_shares_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "worker_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_subscriptions: {
        Row: {
          busy: NonNullable<Json>
          busy_until: string | null
          color: string
          created_at: string
          id: string
          last_error: string | null
          last_fetched_at: string | null
          last_status: string
          name: string
          show_in_calendar: boolean
          updated_at: string
          url_cipher: string
          url_hint: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          busy?: NonNullable<Json>
          busy_until?: string | null
          color?: string
          created_at?: string
          id?: string
          last_error?: string | null
          last_fetched_at?: string | null
          last_status?: string
          name: string
          show_in_calendar?: boolean
          updated_at?: string
          url_cipher: string
          url_hint: string
          user_id?: string
        }
        Update: {
          busy?: NonNullable<Json>
          busy_until?: string | null
          color?: string
          created_at?: string
          id?: string
          last_error?: string | null
          last_fetched_at?: string | null
          last_status?: string
          name?: string
          show_in_calendar?: boolean
          updated_at?: string
          url_cipher?: string
          url_hint?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_sync_outbox: {
        Row: {
          attempts: number
          claimed_until: string | null
          created_at: string
          event_id: string
          id: number
          last_error: string | null
          link: Json | null
          op: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_until?: string | null
          created_at?: string
          event_id: string
          id?: never
          last_error?: string | null
          link?: Json | null
          op: string
          user_id: string
        }
        Update: {
          attempts?: number
          claimed_until?: string | null
          created_at?: string
          event_id?: string
          id?: never
          last_error?: string | null
          link?: Json | null
          op?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_view_people: {
        Row: {
          hidden: boolean
          person_id: string
          tone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          hidden?: boolean
          person_id: string
          tone?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          hidden?: boolean
          person_id?: string
          tone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      call_time_stats: {
        Row: {
          attempts: number
          country_code: string
          created_at: string
          day_of_week: number
          hour: number
          id: string
          meetings: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          country_code: string
          created_at?: string
          day_of_week: number
          hour: number
          id?: string
          meetings?: number
          updated_at?: string
        }
        Update: {
          attempts?: number
          country_code?: string
          created_at?: string
          day_of_week?: number
          hour?: number
          id?: string
          meetings?: number
          updated_at?: string
        }
        Relationships: []
      }
      chat_attachment_files: {
        Row: {
          created_at: string
          last_opened_at: string | null
          message_id: string
          owner_id: string
          path: string
          size: number
          trashed_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_opened_at?: string | null
          message_id: string
          owner_id: string
          path: string
          size: number
          trashed_at?: string | null
        }
        Update: {
          created_at?: string
          last_opened_at?: string | null
          message_id?: string
          owner_id?: string
          path?: string
          size?: number
          trashed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_attachment_files_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_channels: {
        Row: {
          archived_at: string | null
          color: string | null
          created_at: string
          direct_key: string | null
          group_id: string | null
          id: string
          kind: string
          muted_all: boolean
          name: string | null
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          color?: string | null
          created_at?: string
          direct_key?: string | null
          group_id?: string | null
          id?: string
          kind: string
          muted_all?: boolean
          name?: string | null
          owner_id: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          color?: string | null
          created_at?: string
          direct_key?: string | null
          group_id?: string | null
          id?: string
          kind?: string
          muted_all?: boolean
          name?: string | null
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_channels_group_id_owner_id_fkey"
            columns: ["group_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "worker_groups"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      chat_email_log: {
        Row: {
          last_sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_sent_at?: string
          user_id: string
        }
        Update: {
          last_sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      chat_members: {
        Row: {
          channel_id: string
          created_at: string
          last_read_at: string | null
          member: string
          muted: boolean
          owner_id: string
          pinned_at: string | null
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          created_at?: string
          last_read_at?: string | null
          member?: never
          muted?: boolean
          owner_id: string
          pinned_at?: string | null
          worker_id?: string | null
        }
        Update: {
          channel_id?: string
          created_at?: string
          last_read_at?: string | null
          member?: never
          muted?: boolean
          owner_id?: string
          pinned_at?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_members_channel_id_owner_id_fkey"
            columns: ["channel_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "chat_members_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          attachments: NonNullable<Json>
          body: string
          channel_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          owner_id: string
          reply_to_id: string | null
          sender: string | null
          sender_is_owner: boolean
          sender_user_id: string | null
          sender_worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          body?: string
          channel_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          owner_id: string
          reply_to_id?: string | null
          sender?: never
          sender_is_owner?: boolean
          sender_user_id?: string | null
          sender_worker_id?: string | null
        }
        Update: {
          attachments?: NonNullable<Json>
          body?: string
          channel_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          owner_id?: string
          reply_to_id?: string | null
          sender?: never
          sender_is_owner?: boolean
          sender_user_id?: string | null
          sender_worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_channel_id_owner_id_fkey"
            columns: ["channel_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "chat_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_worker_id_owner_id_fkey"
            columns: ["sender_worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      cold_calling_meeting_settings: {
        Row: {
          event_type_id: string | null
          host_mode: string
          host_user_id: string | null
          ignore_notice: boolean
          space_id: string
          type_locked: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          event_type_id?: string | null
          host_mode?: string
          host_user_id?: string | null
          ignore_notice?: boolean
          space_id: string
          type_locked?: boolean
          updated_at?: string
        }
        Update: {
          event_type_id?: string | null
          host_mode?: string
          host_user_id?: string | null
          ignore_notice?: boolean
          space_id?: string
          type_locked?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cold_calling_meeting_settings_event_type_id_fkey"
            columns: ["event_type_id"]
            isOneToOne: false
            referencedRelation: "event_types"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_activities: {
        Row: {
          actor_id: string | null
          attachments: NonNullable<Json>
          contact_id: string | null
          content: string | null
          created_at: string
          created_via: string
          created_via_client: string | null
          deal_id: string | null
          edited_at: string | null
          id: string
          occurred_at: string
          type: Database["public"]["Enums"]["contact_activity_type"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          attachments?: NonNullable<Json>
          contact_id?: string | null
          content?: string | null
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          deal_id?: string | null
          edited_at?: string | null
          id?: string
          occurred_at?: string
          type: Database["public"]["Enums"]["contact_activity_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          attachments?: NonNullable<Json>
          contact_id?: string | null
          content?: string | null
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          deal_id?: string | null
          edited_at?: string | null
          id?: string
          occurred_at?: string
          type?: Database["public"]["Enums"]["contact_activity_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_activities_contact_id_user_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "contact_activities_contact_id_user_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "contact_activities_deal_id_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      contact_assignees: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          assignee_id: string
          contact_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          assignee_id: string
          contact_id: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          assignee_id?: string
          contact_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_assignees_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_assignees_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_email_hosts: {
        Row: {
          host: string
          next_at: string
        }
        ComputedFields: never
        Insert: {
          host: string
          next_at?: string
        }
        Update: {
          host?: string
          next_at?: string
        }
        Relationships: []
      }
      contact_email_lookups: {
        Row: {
          attempts: number
          batch_id: string
          contact_id: string
          created_at: string
          finished_at: string | null
          found: number
          host: string
          id: string
          origin: string
          reason: string | null
          requested_by: string | null
          started_at: string | null
          status: string
          user_id: string
          website: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          batch_id: string
          contact_id: string
          created_at?: string
          finished_at?: string | null
          found?: number
          host: string
          id?: string
          origin: string
          reason?: string | null
          requested_by?: string | null
          started_at?: string | null
          status?: string
          user_id: string
          website: string
        }
        Update: {
          attempts?: number
          batch_id?: string
          contact_id?: string
          created_at?: string
          finished_at?: string | null
          found?: number
          host?: string
          id?: string
          origin?: string
          reason?: string | null
          requested_by?: string | null
          started_at?: string | null
          status?: string
          user_id?: string
          website?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_email_lookups_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_email_lookups_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_table_entries: {
        Row: {
          answers: NonNullable<Json>
          contact_id: string
          created_at: string
          id: string
          moved_at: string
          table_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          contact_id: string
          created_at?: string
          id?: string
          moved_at?: string
          table_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          contact_id?: string
          created_at?: string
          id?: string
          moved_at?: string
          table_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_table_entries_contact_id_user_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "contact_table_entries_contact_id_user_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "contact_table_entries_table_id_user_id_fkey"
            columns: ["table_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_tables"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      contact_table_fields: {
        Row: {
          created_at: string
          default_value: string | null
          depends_on_field_id: string | null
          depends_on_value: string | null
          id: string
          label: string
          options: Json | null
          position: number
          required: boolean
          system_key: string | null
          table_id: string
          type: Database["public"]["Enums"]["contact_field_type"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_value?: string | null
          depends_on_field_id?: string | null
          depends_on_value?: string | null
          id?: string
          label: string
          options?: Json | null
          position?: number
          required?: boolean
          system_key?: string | null
          table_id: string
          type: Database["public"]["Enums"]["contact_field_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          default_value?: string | null
          depends_on_field_id?: string | null
          depends_on_value?: string | null
          id?: string
          label?: string
          options?: Json | null
          position?: number
          required?: boolean
          system_key?: string | null
          table_id?: string
          type?: Database["public"]["Enums"]["contact_field_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_table_fields_depends_on_field_id_fkey"
            columns: ["depends_on_field_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_table_fields"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "contact_table_fields_table_id_user_id_fkey"
            columns: ["table_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_tables"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      contact_table_moves: {
        Row: {
          actor_id: string | null
          answers: NonNullable<Json>
          contact_id: string
          created_at: string
          from_table_id: string | null
          id: string
          source: string | null
          to_table_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          answers?: NonNullable<Json>
          contact_id: string
          created_at?: string
          from_table_id?: string | null
          id?: string
          source?: string | null
          to_table_id?: string | null
          user_id: string
        }
        Update: {
          actor_id?: string | null
          answers?: NonNullable<Json>
          contact_id?: string
          created_at?: string
          from_table_id?: string | null
          id?: string
          source?: string | null
          to_table_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_table_moves_contact_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "contact_table_moves_contact_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "contact_table_moves_from_table_id_fkey"
            columns: ["from_table_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_tables"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "contact_table_moves_to_table_id_fkey"
            columns: ["to_table_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_tables"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      contact_tables: {
        Row: {
          color: string
          created_at: string
          id: string
          is_system: boolean
          name: string
          position: number
          system_key: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          is_system?: boolean
          name: string
          position?: number
          system_key?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          is_system?: boolean
          name?: string
          position?: number
          system_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          address: string | null
          city: string | null
          company_name: string | null
          company_reg_no: string | null
          country_code: string | null
          created_at: string
          created_by: string | null
          created_via: string
          created_via_client: string | null
          deleted_at: string | null
          deleted_by: string | null
          email: string | null
          email_confidence: string | null
          email_extra: string[]
          email_source: string | null
          email_source_url: string | null
          external_place_id: string | null
          first_name: string | null
          generated_industry: string | null
          id: string
          is_demo: boolean
          last_name: string | null
          notes: string | null
          owner_id: string | null
          phone: string | null
          phone_normalized: string | null
          postal_code: string | null
          source: Database["public"]["Enums"]["contact_source"]
          tags: string[]
          updated_at: string
          user_id: string
          vat_no: string | null
          website: string | null
          activity_contact_name: string | null
        }
        ComputedFields: "activity_contact_name"
        Insert: {
          address?: string | null
          city?: string | null
          company_name?: string | null
          company_reg_no?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          created_via_client?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          email_confidence?: string | null
          email_extra?: string[]
          email_source?: string | null
          email_source_url?: string | null
          external_place_id?: string | null
          first_name?: string | null
          generated_industry?: string | null
          id?: string
          is_demo?: boolean
          last_name?: string | null
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          phone_normalized?: string | null
          postal_code?: string | null
          source?: Database["public"]["Enums"]["contact_source"]
          tags?: string[]
          updated_at?: string
          user_id: string
          vat_no?: string | null
          website?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          company_name?: string | null
          company_reg_no?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          created_via_client?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          email_confidence?: string | null
          email_extra?: string[]
          email_source?: string | null
          email_source_url?: string | null
          external_place_id?: string | null
          first_name?: string | null
          generated_industry?: string | null
          id?: string
          is_demo?: boolean
          last_name?: string | null
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          phone_normalized?: string | null
          postal_code?: string | null
          source?: Database["public"]["Enums"]["contact_source"]
          tags?: string[]
          updated_at?: string
          user_id?: string
          vat_no?: string | null
          website?: string | null
        }
        Relationships: []
      }
      crm_tasks: {
        Row: {
          assignee_id: string | null
          completed_at: string | null
          completed_by: string | null
          completion_note: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          created_via: string
          created_via_client: string | null
          deal_id: string | null
          description: string | null
          due_at: string
          duration_minutes: number
          id: string
          is_demo: boolean
          reward_amount: number | null
          reward_currency: string | null
          status: Database["public"]["Enums"]["crm_task_status"]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          completion_note?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          created_via_client?: string | null
          deal_id?: string | null
          description?: string | null
          due_at: string
          duration_minutes?: number
          id?: string
          is_demo?: boolean
          reward_amount?: number | null
          reward_currency?: string | null
          status?: Database["public"]["Enums"]["crm_task_status"]
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assignee_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          completion_note?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          created_via_client?: string | null
          deal_id?: string | null
          description?: string | null
          due_at?: string
          duration_minutes?: number
          id?: string
          is_demo?: boolean
          reward_amount?: number | null
          reward_currency?: string | null
          status?: Database["public"]["Enums"]["crm_task_status"]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_tasks_contact_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "crm_tasks_contact_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "crm_tasks_deal_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      custom_themes: {
        Row: {
          created_at: string
          id: string
          name: string
          share_code: string
          tokens: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          share_code: string
          tokens: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          share_code?: string
          tokens?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      dashboard_defaults: {
        Row: {
          group_id: string | null
          id: string
          items: NonNullable<Json>
          space_id: string
          target: string
          updated_at: string
          updated_by: string | null
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          group_id?: string | null
          id?: string
          items?: NonNullable<Json>
          space_id: string
          target: string
          updated_at?: string
          updated_by?: string | null
          worker_id?: string | null
        }
        Update: {
          group_id?: string | null
          id?: string
          items?: NonNullable<Json>
          space_id?: string
          target?: string
          updated_at?: string
          updated_by?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dashboard_defaults_group_fk"
            columns: ["group_id", "space_id"]
            isOneToOne: false
            referencedRelation: "worker_groups"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "dashboard_defaults_worker_fk"
            columns: ["worker_id", "space_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      dashboard_layouts: {
        Row: {
          based_on: string | null
          created_at: string
          id: string
          is_default: boolean
          items: Json | null
          name: string | null
          position: number
          space_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          based_on?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          items?: Json | null
          name?: string | null
          position?: number
          space_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          based_on?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          items?: Json | null
          name?: string | null
          position?: number
          space_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      deal_assignees: {
        Row: {
          assignee_id: string
          created_at: string
          created_by: string | null
          deal_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assignee_id: string
          created_at?: string
          created_by?: string | null
          deal_id: string
          user_id: string
        }
        Update: {
          assignee_id?: string
          created_at?: string
          created_by?: string | null
          deal_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_assignees_deal_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      deal_attachments: {
        Row: {
          content: string
          created_at: string
          created_by: string | null
          deal_id: string
          id: string
          kind: string
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by?: string | null
          deal_id: string
          id?: string
          kind?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string | null
          deal_id?: string
          id?: string
          kind?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_attachments_deal_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      deal_contacts: {
        Row: {
          contact_id: string
          created_at: string
          created_by: string | null
          deal_id: string
          id: string
          is_primary: boolean
          note: string | null
          position: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          created_by?: string | null
          deal_id: string
          id?: string
          is_primary?: boolean
          note?: string | null
          position?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          created_by?: string | null
          deal_id?: string
          id?: string
          is_primary?: boolean
          note?: string | null
          position?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_contacts_contact_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "deal_contacts_contact_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "deal_contacts_deal_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      deal_events: {
        Row: {
          actor_id: string | null
          deal_id: string
          id: string
          kind: string
          occurred_at: string
          payload: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          deal_id: string
          id?: string
          kind: string
          occurred_at?: string
          payload?: NonNullable<Json>
          user_id: string
        }
        Update: {
          actor_id?: string | null
          deal_id?: string
          id?: string
          kind?: string
          occurred_at?: string
          payload?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_events_deal_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      deals: {
        Row: {
          assignee_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          created_via: string
          created_via_client: string | null
          currency: string
          deadline_date: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          entered_stage_at: string
          expected_close_date: string | null
          id: string
          is_demo: boolean
          last_activity_at: string
          lost_at: string | null
          lost_reason: string | null
          position: number
          reward_amount: number | null
          reward_currency: string | null
          stage_id: string
          title: string
          updated_at: string
          user_id: string
          value: number | null
          won_at: string | null
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          created_via_client?: string | null
          currency?: string
          deadline_date?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          entered_stage_at?: string
          expected_close_date?: string | null
          id?: string
          is_demo?: boolean
          last_activity_at?: string
          lost_at?: string | null
          lost_reason?: string | null
          position?: number
          reward_amount?: number | null
          reward_currency?: string | null
          stage_id: string
          title: string
          updated_at?: string
          user_id: string
          value?: number | null
          won_at?: string | null
        }
        Update: {
          assignee_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          created_via_client?: string | null
          currency?: string
          deadline_date?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          entered_stage_at?: string
          expected_close_date?: string | null
          id?: string
          is_demo?: boolean
          last_activity_at?: string
          lost_at?: string | null
          lost_reason?: string | null
          position?: number
          reward_amount?: number | null
          reward_currency?: string | null
          stage_id?: string
          title?: string
          updated_at?: string
          user_id?: string
          value?: number | null
          won_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deals_contact_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "deals_contact_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "deals_stage_id_user_id_fkey"
            columns: ["stage_id", "user_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      deployments: {
        Row: {
          base_sha: string | null
          branch: string | null
          built_at: string | null
          commits: NonNullable<Json>
          deployed_at: string
          environment: string
          files_changed: number
          id: string
          migrations: string[]
          repo_url: string | null
          sha: string
          truncated: boolean
          version: string
        }
        ComputedFields: never
        Insert: {
          base_sha?: string | null
          branch?: string | null
          built_at?: string | null
          commits?: NonNullable<Json>
          deployed_at?: string
          environment: string
          files_changed?: number
          id?: string
          migrations?: string[]
          repo_url?: string | null
          sha: string
          truncated?: boolean
          version: string
        }
        Update: {
          base_sha?: string | null
          branch?: string | null
          built_at?: string | null
          commits?: NonNullable<Json>
          deployed_at?: string
          environment?: string
          files_changed?: number
          id?: string
          migrations?: string[]
          repo_url?: string | null
          sha?: string
          truncated?: boolean
          version?: string
        }
        Relationships: []
      }
      email_log: {
        Row: {
          created_at: string
          id: string
          kind: string
          provider_id: string | null
          recipient_hash: string
          scheduled_for: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          provider_id?: string | null
          recipient_hash: string
          scheduled_for?: string | null
          status: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          provider_id?: string | null
          recipient_hash?: string
          scheduled_for?: string | null
          status?: string
        }
        Relationships: []
      }
      error_alert_sends: {
        Row: {
          created_at: string
          event_id: string | null
          events: number
          failure: string | null
          fingerprint: string | null
          id: string
          kind: string
          message: Json | null
          recipients: number
          sent_at: string | null
          status: string
          to_emails: string[] | null
          transport: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string | null
          events?: number
          failure?: string | null
          fingerprint?: string | null
          id?: string
          kind: string
          message?: Json | null
          recipients?: number
          sent_at?: string | null
          status?: string
          to_emails?: string[] | null
          transport?: string
        }
        Update: {
          created_at?: string
          event_id?: string | null
          events?: number
          failure?: string | null
          fingerprint?: string | null
          id?: string
          kind?: string
          message?: Json | null
          recipients?: number
          sent_at?: string | null
          status?: string
          to_emails?: string[] | null
          transport?: string
        }
        Relationships: [
          {
            foreignKeyName: "error_alert_sends_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "error_events"
            referencedColumns: ["id"]
          },
        ]
      }
      error_events: {
        Row: {
          action: string | null
          alert: string
          app_version: string | null
          browser: string | null
          code: string
          country: string | null
          created_at: string
          device: string | null
          digest: string | null
          environment: string | null
          fingerprint: string
          id: string
          ip_hash: string | null
          locale: string | null
          message: string
          origin: string | null
          page: string
          source: string
          stack: string | null
          transport: string
          user_id: string | null
          viewport: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          alert?: string
          app_version?: string | null
          browser?: string | null
          code: string
          country?: string | null
          created_at?: string
          device?: string | null
          digest?: string | null
          environment?: string | null
          fingerprint: string
          id?: string
          ip_hash?: string | null
          locale?: string | null
          message: string
          origin?: string | null
          page: string
          source: string
          stack?: string | null
          transport?: string
          user_id?: string | null
          viewport?: string | null
        }
        Update: {
          action?: string | null
          alert?: string
          app_version?: string | null
          browser?: string | null
          code?: string
          country?: string | null
          created_at?: string
          device?: string | null
          digest?: string | null
          environment?: string | null
          fingerprint?: string
          id?: string
          ip_hash?: string | null
          locale?: string | null
          message?: string
          origin?: string | null
          page?: string
          source?: string
          stack?: string | null
          transport?: string
          user_id?: string | null
          viewport?: string | null
        }
        Relationships: []
      }
      error_groups: {
        Row: {
          fingerprint: string
          note: string | null
          resolved_at: string | null
          returned_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          fingerprint: string
          note?: string | null
          resolved_at?: string | null
          returned_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          fingerprint?: string
          note?: string | null
          resolved_at?: string | null
          returned_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      event_types: {
        Row: {
          active: boolean
          buffer_after_min: number
          buffer_before_min: number
          calendar_sources: Json | null
          color: string
          confirmation_note: string | null
          created_at: string
          custom_availability: boolean
          deal_stage_id: string | null
          description: string | null
          duration_min: number
          id: string
          location_kind: string
          location_text: string | null
          max_days_ahead: number
          max_per_day: number | null
          min_notice_hours: number
          name: string
          position: number
          profile_id: string
          questions: NonNullable<Json>
          reminders: NonNullable<Json>
          requires_approval: boolean
          slot_step_min: number
          slug: string
          space_id: string
          updated_at: string
          user_id: string
          video_source: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          buffer_after_min?: number
          buffer_before_min?: number
          calendar_sources?: Json | null
          color?: string
          confirmation_note?: string | null
          created_at?: string
          custom_availability?: boolean
          deal_stage_id?: string | null
          description?: string | null
          duration_min?: number
          id?: string
          location_kind?: string
          location_text?: string | null
          max_days_ahead?: number
          max_per_day?: number | null
          min_notice_hours?: number
          name: string
          position?: number
          profile_id: string
          questions?: NonNullable<Json>
          reminders?: NonNullable<Json>
          requires_approval?: boolean
          slot_step_min?: number
          slug: string
          space_id: string
          updated_at?: string
          user_id: string
          video_source?: string
        }
        Update: {
          active?: boolean
          buffer_after_min?: number
          buffer_before_min?: number
          calendar_sources?: Json | null
          color?: string
          confirmation_note?: string | null
          created_at?: string
          custom_availability?: boolean
          deal_stage_id?: string | null
          description?: string | null
          duration_min?: number
          id?: string
          location_kind?: string
          location_text?: string | null
          max_days_ahead?: number
          max_per_day?: number | null
          min_notice_hours?: number
          name?: string
          position?: number
          profile_id?: string
          questions?: NonNullable<Json>
          reminders?: NonNullable<Json>
          requires_approval?: boolean
          slot_step_min?: number
          slug?: string
          space_id?: string
          updated_at?: string
          user_id?: string
          video_source?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_types_deal_stage_fkey"
            columns: ["deal_stage_id", "space_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "event_types_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "scheduler_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rate_sources: {
        Row: {
          last_attempt_at: string
          last_error: string | null
          last_success_at: string | null
          rates: number
          source: string
        }
        ComputedFields: never
        Insert: {
          last_attempt_at: string
          last_error?: string | null
          last_success_at?: string | null
          rates?: number
          source: string
        }
        Update: {
          last_attempt_at?: string
          last_error?: string | null
          last_success_at?: string | null
          rates?: number
          source?: string
        }
        Relationships: []
      }
      exchange_rates: {
        Row: {
          base: string
          code: string
          fetched_at: string
          rate: number
          source: string
        }
        ComputedFields: never
        Insert: {
          base?: string
          code: string
          fetched_at: string
          rate: number
          source: string
        }
        Update: {
          base?: string
          code?: string
          fetched_at?: string
          rate?: number
          source?: string
        }
        Relationships: []
      }
      fakturoid_connections: {
        Row: {
          account_slug: string
          connected_at: string
          created_at: string
          encrypted_credentials: string
          id: string
          last_sync_error: string | null
          last_synced_at: string | null
          move_deal_on_paid: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_slug: string
          connected_at?: string
          created_at?: string
          encrypted_credentials: string
          id?: string
          last_sync_error?: string | null
          last_synced_at?: string | null
          move_deal_on_paid?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          account_slug?: string
          connected_at?: string
          created_at?: string
          encrypted_credentials?: string
          id?: string
          last_sync_error?: string | null
          last_synced_at?: string | null
          move_deal_on_paid?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      feature_requests: {
        Row: {
          admin_note: string | null
          created_at: string
          description: string | null
          id: string
          status: Database["public"]["Enums"]["feature_request_status"]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          created_at?: string
          description?: string | null
          id?: string
          status?: Database["public"]["Enums"]["feature_request_status"]
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          description?: string | null
          id?: string
          status?: Database["public"]["Enums"]["feature_request_status"]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      finance_plan_cells: {
        Row: {
          actual: number | null
          note: string | null
          planned: number
          row_id: string
          updated_at: string
          user_id: string
          week: number
        }
        ComputedFields: never
        Insert: {
          actual?: number | null
          note?: string | null
          planned?: number
          row_id: string
          updated_at?: string
          user_id: string
          week: number
        }
        Update: {
          actual?: number | null
          note?: string | null
          planned?: number
          row_id?: string
          updated_at?: string
          user_id?: string
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "finance_plan_cells_row_fkey"
            columns: ["row_id", "user_id"]
            isOneToOne: false
            referencedRelation: "finance_plan_rows"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      finance_plan_months: {
        Row: {
          closed: boolean
          created_at: string
          created_by: string | null
          currency: string
          id: string
          month: string
          opening_capital: number
          reserve: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          closed?: boolean
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          month: string
          opening_capital?: number
          reserve?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          closed?: boolean
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          month?: string
          opening_capital?: number
          reserve?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      finance_plan_rows: {
        Row: {
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["transaction_type"]
          label: string
          month: string
          position: number
          source: string
          source_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["transaction_type"]
          label: string
          month: string
          position?: number
          source?: string
          source_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["transaction_type"]
          label?: string
          month?: string
          position?: number
          source?: string
          source_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_plan_rows_month_fkey"
            columns: ["user_id", "month"]
            isOneToOne: false
            referencedRelation: "finance_plan_months"
            referencedColumns: ["user_id", "month"]
          },
        ]
      }
      generation_keyword_stats: {
        Row: {
          day: string
          keyword: string
          searches: number
        }
        ComputedFields: never
        Insert: {
          day: string
          keyword: string
          searches?: number
        }
        Update: {
          day?: string
          keyword?: string
          searches?: number
        }
        Relationships: []
      }
      grady_actions: {
        Row: {
          conversation_id: string | null
          created_at: string
          decided_at: string | null
          error: string | null
          id: string
          input: NonNullable<Json>
          message_id: string | null
          result: Json | null
          risk: string
          space_id: string
          status: string
          tool: string
          undone_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          created_at?: string
          decided_at?: string | null
          error?: string | null
          id?: string
          input?: NonNullable<Json>
          message_id?: string | null
          result?: Json | null
          risk: string
          space_id: string
          status?: string
          tool: string
          undone_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          decided_at?: string | null
          error?: string | null
          id?: string
          input?: NonNullable<Json>
          message_id?: string | null
          result?: Json | null
          risk?: string
          space_id?: string
          status?: string
          tool?: string
          undone_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grady_actions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "jarvis_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      grady_batches: {
        Row: {
          batch_id: string
          collected_at: string | null
          created_at: string
          id: string
          items: NonNullable<Json>
          kind: string
          model: string
          status: string
          summary: Json | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          collected_at?: string | null
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          kind: string
          model: string
          status?: string
          summary?: Json | null
        }
        Update: {
          batch_id?: string
          collected_at?: string | null
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          kind?: string
          model?: string
          status?: string
          summary?: Json | null
        }
        Relationships: []
      }
      guide_answers: {
        Row: {
          answer: NonNullable<Json>
          cache_key: string
          created_at: string
          hits: number
          last_hit_at: string
          locale: string
          map_version: string
          question_norm: string | null
          rights: string | null
          role: string
          scope_key: string | null
          section: string
        }
        ComputedFields: never
        Insert: {
          answer: NonNullable<Json>
          cache_key: string
          created_at?: string
          hits?: number
          last_hit_at?: string
          locale: string
          map_version: string
          question_norm?: string | null
          rights?: string | null
          role: string
          scope_key?: string | null
          section: string
        }
        Update: {
          answer?: NonNullable<Json>
          cache_key?: string
          created_at?: string
          hits?: number
          last_hit_at?: string
          locale?: string
          map_version?: string
          question_norm?: string | null
          rights?: string | null
          role?: string
          scope_key?: string | null
          section?: string
        }
        Relationships: []
      }
      guide_faq: {
        Row: {
          answer: NonNullable<Json>
          asked: number
          cached: number
          created_at: string
          edited_answer: Json | null
          edited_at: string | null
          edited_by: string | null
          edited_question: string | null
          helpful: number
          id: string
          internal_only: boolean
          last_asked_at: string
          locale: string
          published: boolean
          published_at: string | null
          question: string
          question_norm: string
          section: string
          unhelpful: number
        }
        ComputedFields: never
        Insert: {
          answer: NonNullable<Json>
          asked?: number
          cached?: number
          created_at?: string
          edited_answer?: Json | null
          edited_at?: string | null
          edited_by?: string | null
          edited_question?: string | null
          helpful?: number
          id?: string
          internal_only?: boolean
          last_asked_at?: string
          locale: string
          published?: boolean
          published_at?: string | null
          question: string
          question_norm: string
          section: string
          unhelpful?: number
        }
        Update: {
          answer?: NonNullable<Json>
          asked?: number
          cached?: number
          created_at?: string
          edited_answer?: Json | null
          edited_at?: string | null
          edited_by?: string | null
          edited_question?: string | null
          helpful?: number
          id?: string
          internal_only?: boolean
          last_asked_at?: string
          locale?: string
          published?: boolean
          published_at?: string | null
          question?: string
          question_norm?: string
          section?: string
          unhelpful?: number
        }
        Relationships: []
      }
      guide_questions: {
        Row: {
          cached: boolean
          created_at: string
          faq_id: string | null
          id: number
          internal: boolean
          locale: string
          outcome: string
          question: string
          question_norm: string
          rate_token: string | null
          rating: number | null
          role: string
          section: string
        }
        ComputedFields: never
        Insert: {
          cached?: boolean
          created_at?: string
          faq_id?: string | null
          id?: never
          internal?: boolean
          locale: string
          outcome: string
          question: string
          question_norm: string
          rate_token?: string | null
          rating?: number | null
          role: string
          section: string
        }
        Update: {
          cached?: boolean
          created_at?: string
          faq_id?: string | null
          id?: never
          internal?: boolean
          locale?: string
          outcome?: string
          question?: string
          question_norm?: string
          rate_token?: string | null
          rating?: number | null
          role?: string
          section?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_questions_faq_id_fkey"
            columns: ["faq_id"]
            isOneToOne: false
            referencedRelation: "guide_faq"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_counters: {
        Row: {
          last_number: number
          user_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          last_number: number
          user_id: string
          year: number
        }
        Update: {
          last_number?: number
          user_id?: string
          year?: number
        }
        Relationships: []
      }
      invoice_profiles: {
        Row: {
          accent_color: string
          account_number: string | null
          bank_code: string | null
          bic: string | null
          city: string | null
          company_reg_no: string | null
          country: string
          created_at: string
          currency: string
          due_days: number
          email: string | null
          footer_text: string | null
          iban: string | null
          name: string
          number_prefix: string
          phone: string | null
          postal_code: string | null
          qr_enabled: boolean
          street: string | null
          style: string
          updated_at: string
          user_id: string
          vat_no: string | null
          vat_payer: boolean
          invoice_supplier_snapshot: Json | null
        }
        ComputedFields: "invoice_supplier_snapshot"
        Insert: {
          accent_color?: string
          account_number?: string | null
          bank_code?: string | null
          bic?: string | null
          city?: string | null
          company_reg_no?: string | null
          country?: string
          created_at?: string
          currency?: string
          due_days?: number
          email?: string | null
          footer_text?: string | null
          iban?: string | null
          name: string
          number_prefix?: string
          phone?: string | null
          postal_code?: string | null
          qr_enabled?: boolean
          street?: string | null
          style?: string
          updated_at?: string
          user_id: string
          vat_no?: string | null
          vat_payer?: boolean
        }
        Update: {
          accent_color?: string
          account_number?: string | null
          bank_code?: string | null
          bic?: string | null
          city?: string | null
          company_reg_no?: string | null
          country?: string
          created_at?: string
          currency?: string
          due_days?: number
          email?: string | null
          footer_text?: string | null
          iban?: string | null
          name?: string
          number_prefix?: string
          phone?: string | null
          postal_code?: string | null
          qr_enabled?: boolean
          street?: string | null
          style?: string
          updated_at?: string
          user_id?: string
          vat_no?: string | null
          vat_payer?: boolean
        }
        Relationships: []
      }
      invoices: {
        Row: {
          accent_color: string | null
          amount: number
          cancelled_at: string | null
          contact_id: string | null
          created_at: string
          credited_invoice_id: string | null
          currency: string
          customer: NonNullable<Json>
          customer_name: string | null
          deal_id: string | null
          due_on: string | null
          fakturoid_id: number | null
          id: string
          issued_on: string | null
          items: NonNullable<Json>
          kind: string
          locale: string
          note: string | null
          number: string | null
          paid_on: string | null
          pdf_path: string | null
          qr_enabled: boolean
          rounding: number
          sent_at: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          style: string | null
          subtotal: number
          supplier: Json | null
          taxable_on: string | null
          total: number
          updated_at: string
          user_id: string
          variable_symbol: string | null
          vat_mode: string
          vat_total: number
        }
        ComputedFields: never
        Insert: {
          accent_color?: string | null
          amount: number
          cancelled_at?: string | null
          contact_id?: string | null
          created_at?: string
          credited_invoice_id?: string | null
          currency?: string
          customer?: NonNullable<Json>
          customer_name?: string | null
          deal_id?: string | null
          due_on?: string | null
          fakturoid_id?: number | null
          id?: string
          issued_on?: string | null
          items?: NonNullable<Json>
          kind?: string
          locale?: string
          note?: string | null
          number?: string | null
          paid_on?: string | null
          pdf_path?: string | null
          qr_enabled?: boolean
          rounding?: number
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          style?: string | null
          subtotal?: number
          supplier?: Json | null
          taxable_on?: string | null
          total?: number
          updated_at?: string
          user_id: string
          variable_symbol?: string | null
          vat_mode?: string
          vat_total?: number
        }
        Update: {
          accent_color?: string | null
          amount?: number
          cancelled_at?: string | null
          contact_id?: string | null
          created_at?: string
          credited_invoice_id?: string | null
          currency?: string
          customer?: NonNullable<Json>
          customer_name?: string | null
          deal_id?: string | null
          due_on?: string | null
          fakturoid_id?: number | null
          id?: string
          issued_on?: string | null
          items?: NonNullable<Json>
          kind?: string
          locale?: string
          note?: string | null
          number?: string | null
          paid_on?: string | null
          pdf_path?: string | null
          qr_enabled?: boolean
          rounding?: number
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          style?: string | null
          subtotal?: number
          supplier?: Json | null
          taxable_on?: string | null
          total?: number
          updated_at?: string
          user_id?: string
          variable_symbol?: string | null
          vat_mode?: string
          vat_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_contact_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "invoices_contact_id_fkey"
            columns: ["contact_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "invoices_credited_invoice_fkey"
            columns: ["credited_invoice_id", "user_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "invoices_deal_id_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      jarvis_budget_alerts: {
        Row: {
          created_at: string
          day: string
          kind: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          kind: string
        }
        Update: {
          created_at?: string
          day?: string
          kind?: string
        }
        Relationships: []
      }
      jarvis_conversations: {
        Row: {
          archived_at: string | null
          created_at: string
          history_summary: string | null
          history_summary_until: string | null
          id: string
          last_message_at: string | null
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          history_summary?: string | null
          history_summary_until?: string | null
          id?: string
          last_message_at?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          history_summary?: string | null
          history_summary_until?: string | null
          id?: string
          last_message_at?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      jarvis_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          model: string | null
          rating: string | null
          role: Database["public"]["Enums"]["jarvis_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          model?: string | null
          rating?: string | null
          role: Database["public"]["Enums"]["jarvis_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          model?: string | null
          rating?: string | null
          role?: Database["public"]["Enums"]["jarvis_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jarvis_messages_conversation_id_user_id_fkey"
            columns: ["conversation_id", "user_id"]
            isOneToOne: false
            referencedRelation: "jarvis_conversations"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      jarvis_suggestions: {
        Row: {
          action: NonNullable<Json>
          answered_at: string | null
          created_at: string
          dedupe_key: string | null
          dismissed_at: string | null
          id: string
          kind: string
          payload: NonNullable<Json>
          seen_at: string | null
          shown_at: string | null
          snoozed_until: string | null
          text: string
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action?: NonNullable<Json>
          answered_at?: string | null
          created_at?: string
          dedupe_key?: string | null
          dismissed_at?: string | null
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          seen_at?: string | null
          shown_at?: string | null
          snoozed_until?: string | null
          text: string
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          action?: NonNullable<Json>
          answered_at?: string | null
          created_at?: string
          dedupe_key?: string | null
          dismissed_at?: string | null
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          seen_at?: string | null
          shown_at?: string | null
          snoozed_until?: string | null
          text?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      jarvis_watch_state: {
        Row: {
          created_at: string
          last_run_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_run_at: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          last_run_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      level_rewards: {
        Row: {
          level: number
          unlock_key: string
        }
        ComputedFields: never
        Insert: {
          level: number
          unlock_key: string
        }
        Update: {
          level?: number
          unlock_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "level_rewards_unlock_key_fkey"
            columns: ["unlock_key"]
            isOneToOne: false
            referencedRelation: "unlock_definitions"
            referencedColumns: ["key"]
          },
        ]
      }
      mcp_calls: {
        Row: {
          created_at: string
          error: string | null
          grant_id: string
          id: string
          level: string
          ok: boolean
          space_id: string
          summary: string | null
          tool: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          grant_id: string
          id?: string
          level: string
          ok: boolean
          space_id: string
          summary?: string | null
          tool: string
          user_id: string
        }
        Update: {
          created_at?: string
          error?: string | null
          grant_id?: string
          id?: string
          level?: string
          ok?: boolean
          space_id?: string
          summary?: string | null
          tool?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_calls_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "mcp_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_grants: {
        Row: {
          client_id: string
          client_name: string
          created_at: string
          id: string
          last_used_at: string | null
          level: string
          redirect_host: string | null
          revoked_at: string | null
          session_cipher: string | null
          space_id: string
          space_ids: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_name: string
          created_at?: string
          id?: string
          last_used_at?: string | null
          level: string
          redirect_host?: string | null
          revoked_at?: string | null
          session_cipher?: string | null
          space_id: string
          space_ids: string[]
          user_id: string
        }
        Update: {
          client_id?: string
          client_name?: string
          created_at?: string
          id?: string
          last_used_at?: string | null
          level?: string
          redirect_host?: string | null
          revoked_at?: string | null
          session_cipher?: string | null
          space_id?: string
          space_ids?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_grants_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "oauth_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_rate: {
        Row: {
          bucket: string
          grant_id: string
          hits: number
        }
        ComputedFields: never
        Insert: {
          bucket: string
          grant_id: string
          hits?: number
        }
        Update: {
          bucket?: string
          grant_id?: string
          hits?: number
        }
        Relationships: [
          {
            foreignKeyName: "mcp_rate_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "mcp_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_space_settings: {
        Row: {
          enabled: boolean
          space_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          space_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          space_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      meeting_surveys: {
        Row: {
          answers: NonNullable<Json>
          booking_id: string | null
          created_at: string
          deal_id: string
          id: string
          stage_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          booking_id?: string | null
          created_at?: string
          deal_id: string
          id?: string
          stage_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          booking_id?: string | null
          created_at?: string
          deal_id?: string
          id?: string
          stage_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_surveys_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_surveys_deal_id_user_id_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "meeting_surveys_stage_id_fkey"
            columns: ["stage_id", "user_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          id: string
          joined_at: string | null
          left_at: string | null
          role: string
          space_id: string
          status: string
          updated_at: string
          user_id: string
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          joined_at?: string | null
          left_at?: string | null
          role: string
          space_id: string
          status: string
          updated_at?: string
          user_id: string
          worker_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          joined_at?: string | null
          left_at?: string | null
          role?: string
          space_id?: string
          status?: string
          updated_at?: string
          user_id?: string
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "memberships_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      metrics_daily: {
        Row: {
          computed_at: string
          date: string
          metric_key: string
          segment: NonNullable<Json>
          value: number
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          date: string
          metric_key: string
          segment?: NonNullable<Json>
          value: number
        }
        Update: {
          computed_at?: string
          date?: string
          metric_key?: string
          segment?: NonNullable<Json>
          value?: number
        }
        Relationships: []
      }
      milestone_shares: {
        Row: {
          created_at: string
          created_by: string | null
          group_id: string | null
          id: string
          milestone_id: string
          role: string
          space_id: string
          target_kind: string
          target_user_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          group_id?: string | null
          id?: string
          milestone_id: string
          role: string
          space_id: string
          target_kind: string
          target_user_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          group_id?: string | null
          id?: string
          milestone_id?: string
          role?: string
          space_id?: string
          target_kind?: string
          target_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestone_shares_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "worker_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "milestone_shares_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          ai_feedback: string | null
          ai_feedback_at: string | null
          category: Database["public"]["Enums"]["milestone_category"]
          company_access: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_demo: boolean
          position: number
          reward: string | null
          reward_amount: number | null
          reward_currency: string | null
          reward_worker_id: string | null
          status: Database["public"]["Enums"]["milestone_status"]
          tag: string | null
          target_date: string | null
          template_id: string | null
          title: string
          updated_at: string
          user_id: string
          week_start: string | null
        }
        ComputedFields: never
        Insert: {
          ai_feedback?: string | null
          ai_feedback_at?: string | null
          category?: Database["public"]["Enums"]["milestone_category"]
          company_access?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_demo?: boolean
          position?: number
          reward?: string | null
          reward_amount?: number | null
          reward_currency?: string | null
          reward_worker_id?: string | null
          status?: Database["public"]["Enums"]["milestone_status"]
          tag?: string | null
          target_date?: string | null
          template_id?: string | null
          title: string
          updated_at?: string
          user_id: string
          week_start?: string | null
        }
        Update: {
          ai_feedback?: string | null
          ai_feedback_at?: string | null
          category?: Database["public"]["Enums"]["milestone_category"]
          company_access?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_demo?: boolean
          position?: number
          reward?: string | null
          reward_amount?: number | null
          reward_currency?: string | null
          reward_worker_id?: string | null
          status?: Database["public"]["Enums"]["milestone_status"]
          tag?: string | null
          target_date?: string | null
          template_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          week_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "milestones_reward_worker_fkey"
            columns: ["reward_worker_id", "user_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "milestones_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "path_milestones"
            referencedColumns: ["id"]
          },
        ]
      }
      note_dismissals: {
        Row: {
          created_at: string
          note_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          note_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          note_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_dismissals_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
        ]
      }
      note_folders: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          parent_id: string | null
          position: number
          space_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          parent_id?: string | null
          position?: number
          space_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          position?: number
          space_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "note_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      note_links: {
        Row: {
          created_at: string
          deal_id: string | null
          id: string
          milestone_id: string | null
          note_id: string
          task_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deal_id?: string | null
          id?: string
          milestone_id?: string | null
          note_id: string
          task_id?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          deal_id?: string | null
          id?: string
          milestone_id?: string | null
          note_id?: string
          task_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_links_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_links_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_links_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_links_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      note_mentions: {
        Row: {
          created_at: string
          id: string
          note_id: string
          target_id: string
          target_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note_id: string
          target_id: string
          target_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note_id?: string
          target_id?: string
          target_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_mentions_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
        ]
      }
      note_shares: {
        Row: {
          can_reshare: boolean
          created_at: string
          created_by: string | null
          folder_id: string | null
          group_id: string | null
          id: string
          note_id: string | null
          role: string
          space_id: string
          target_kind: string
          target_user_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          can_reshare?: boolean
          created_at?: string
          created_by?: string | null
          folder_id?: string | null
          group_id?: string | null
          id?: string
          note_id?: string | null
          role: string
          space_id: string
          target_kind: string
          target_user_id?: string | null
          updated_at?: string
        }
        Update: {
          can_reshare?: boolean
          created_at?: string
          created_by?: string | null
          folder_id?: string | null
          group_id?: string | null
          id?: string
          note_id?: string | null
          role?: string
          space_id?: string
          target_kind?: string
          target_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_shares_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "note_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_shares_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "worker_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_shares_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
        ]
      }
      note_versions: {
        Row: {
          authors: string[]
          closed: boolean
          content: NonNullable<Json>
          content_text: string
          created_at: string
          id: string
          kind: string
          note_id: string
          saved_by: string | null
          space_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          authors?: string[]
          closed?: boolean
          content: NonNullable<Json>
          content_text?: string
          created_at?: string
          id?: string
          kind?: string
          note_id: string
          saved_by?: string | null
          space_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          authors?: string[]
          closed?: boolean
          content?: NonNullable<Json>
          content_text?: string
          created_at?: string
          id?: string
          kind?: string
          note_id?: string
          saved_by?: string | null
          space_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_versions_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          content: NonNullable<Json>
          content_text: string
          created_at: string
          created_via: string
          created_via_client: string | null
          deleted_at: string | null
          folder_id: string | null
          folder_private: boolean
          id: string
          is_demo: boolean
          kind: string
          pinned: boolean
          preview: string | null
          search_vector: unknown
          space_id: string
          title: string
          updated_at: string
          user_id: string
          ydoc: string | null
          ydoc_version: number
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          content_text?: string
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          deleted_at?: string | null
          folder_id?: string | null
          folder_private?: boolean
          id?: string
          is_demo?: boolean
          kind?: string
          pinned?: boolean
          preview?: never
          search_vector?: never
          space_id: string
          title?: string
          updated_at?: string
          user_id?: string
          ydoc?: string | null
          ydoc_version?: number
        }
        Update: {
          content?: NonNullable<Json>
          content_text?: string
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          deleted_at?: string | null
          folder_id?: string | null
          folder_private?: boolean
          id?: string
          is_demo?: boolean
          kind?: string
          pinned?: boolean
          preview?: never
          search_vector?: never
          space_id?: string
          title?: string
          updated_at?: string
          user_id?: string
          ydoc?: string | null
          ydoc_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "notes_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "note_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      nps_responses: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          score: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          score: number
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          score?: number
          user_id?: string
        }
        Relationships: []
      }
      oauth_clients: {
        Row: {
          client_name: string
          client_uri: string | null
          created_at: string
          fetched_at: string | null
          id: string
          kind: string
          last_used_at: string | null
          redirect_uris: string[]
        }
        ComputedFields: never
        Insert: {
          client_name: string
          client_uri?: string | null
          created_at?: string
          fetched_at?: string | null
          id: string
          kind: string
          last_used_at?: string | null
          redirect_uris: string[]
        }
        Update: {
          client_name?: string
          client_uri?: string | null
          created_at?: string
          fetched_at?: string | null
          id?: string
          kind?: string
          last_used_at?: string | null
          redirect_uris?: string[]
        }
        Relationships: []
      }
      oauth_codes: {
        Row: {
          client_id: string
          code_challenge: string
          code_hash: string
          created_at: string
          expires_at: string
          grant_id: string
          redirect_uri: string
          resource: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          code_challenge: string
          code_hash: string
          created_at?: string
          expires_at: string
          grant_id: string
          redirect_uri: string
          resource: string
          used_at?: string | null
        }
        Update: {
          client_id?: string
          code_challenge?: string
          code_hash?: string
          created_at?: string
          expires_at?: string
          grant_id?: string
          redirect_uri?: string
          resource?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "oauth_codes_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "mcp_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_tokens: {
        Row: {
          created_at: string
          expires_at: string
          grant_id: string
          kind: string
          resource: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          grant_id: string
          kind: string
          resource: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string
          grant_id?: string
          kind?: string
          resource?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "oauth_tokens_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "mcp_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      offer_counters: {
        Row: {
          last_number: number
          user_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          last_number?: number
          user_id: string
          year: number
        }
        Update: {
          last_number?: number
          user_id?: string
          year?: number
        }
        Relationships: []
      }
      offer_profiles: {
        Row: {
          accent_color: string
          closing_text: string | null
          created_at: string
          footer_text: string | null
          intro_text: string | null
          number_prefix: string
          show_logo: boolean
          signature_name: string | null
          signature_phone: string | null
          signature_title: string | null
          updated_at: string
          user_id: string
          valid_days: number
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          closing_text?: string | null
          created_at?: string
          footer_text?: string | null
          intro_text?: string | null
          number_prefix?: string
          show_logo?: boolean
          signature_name?: string | null
          signature_phone?: string | null
          signature_title?: string | null
          updated_at?: string
          user_id: string
          valid_days?: number
        }
        Update: {
          accent_color?: string
          closing_text?: string | null
          created_at?: string
          footer_text?: string | null
          intro_text?: string | null
          number_prefix?: string
          show_logo?: boolean
          signature_name?: string | null
          signature_phone?: string | null
          signature_title?: string | null
          updated_at?: string
          user_id?: string
          valid_days?: number
        }
        Relationships: []
      }
      offer_rate_events: {
        Row: {
          client_hash: string
          created_at: string
          id: number
          kind: string
        }
        ComputedFields: never
        Insert: {
          client_hash: string
          created_at?: string
          id?: never
          kind: string
        }
        Update: {
          client_hash?: string
          created_at?: string
          id?: never
          kind?: string
        }
        Relationships: []
      }
      offers: {
        Row: {
          contact_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          customer: NonNullable<Json>
          deal_id: string
          decided_at: string | null
          decision_message: string | null
          decision_name: string | null
          discount_kind: string | null
          discount_total: number
          discount_value: number | null
          id: string
          items: NonNullable<Json>
          items_total: number
          last_sent_at: string | null
          locale: string
          number: string | null
          public_token_hash: string | null
          root_id: string | null
          sent_at: string | null
          snapshot: NonNullable<Json>
          status: string
          subtotal: number
          superseded_by: string | null
          title: string
          total: number
          updated_at: string
          user_id: string
          valid_until: string | null
          vat_mode: string
          vat_total: number
          version: number
          view_count: number
          viewed_at: string | null
          offer_require_sender: undefined | null
        }
        ComputedFields: "offer_require_sender"
        Insert: {
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer?: NonNullable<Json>
          deal_id: string
          decided_at?: string | null
          decision_message?: string | null
          decision_name?: string | null
          discount_kind?: string | null
          discount_total?: number
          discount_value?: number | null
          id?: string
          items?: NonNullable<Json>
          items_total?: number
          last_sent_at?: string | null
          locale?: string
          number?: string | null
          public_token_hash?: string | null
          root_id?: string | null
          sent_at?: string | null
          snapshot?: NonNullable<Json>
          status?: string
          subtotal?: number
          superseded_by?: string | null
          title?: string
          total?: number
          updated_at?: string
          user_id: string
          valid_until?: string | null
          vat_mode?: string
          vat_total?: number
          version?: number
          view_count?: number
          viewed_at?: string | null
        }
        Update: {
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          customer?: NonNullable<Json>
          deal_id?: string
          decided_at?: string | null
          decision_message?: string | null
          decision_name?: string | null
          discount_kind?: string | null
          discount_total?: number
          discount_value?: number | null
          id?: string
          items?: NonNullable<Json>
          items_total?: number
          last_sent_at?: string | null
          locale?: string
          number?: string | null
          public_token_hash?: string | null
          root_id?: string | null
          sent_at?: string | null
          snapshot?: NonNullable<Json>
          status?: string
          subtotal?: number
          superseded_by?: string | null
          title?: string
          total?: number
          updated_at?: string
          user_id?: string
          valid_until?: string | null
          vat_mode?: string
          vat_total?: number
          version?: number
          view_count?: number
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "offers_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_deal_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "offers_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_payouts: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          base_amount: number
          code_id: string
          commission_percent: number
          created_at: string
          currency: string
          id: string
          paid_at: string | null
          paid_by: string | null
          payment_id: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_at?: string | null
          approved_by?: string | null
          base_amount: number
          code_id: string
          commission_percent: number
          created_at?: string
          currency: string
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_id?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          base_amount?: number
          code_id?: string
          commission_percent?: number
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_id?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_payouts_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_payouts_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      path_milestones: {
        Row: {
          chapter: number
          created_at: string
          description: NonNullable<Json>
          id: string
          key: string
          path_key: string
          position: number
          reward_hint: Json | null
          title: NonNullable<Json>
          unlock_key: string | null
          xp: number
        }
        ComputedFields: never
        Insert: {
          chapter: number
          created_at?: string
          description: NonNullable<Json>
          id?: string
          key: string
          path_key: string
          position: number
          reward_hint?: Json | null
          title: NonNullable<Json>
          unlock_key?: string | null
          xp: number
        }
        Update: {
          chapter?: number
          created_at?: string
          description?: NonNullable<Json>
          id?: string
          key?: string
          path_key?: string
          position?: number
          reward_hint?: Json | null
          title?: NonNullable<Json>
          unlock_key?: string | null
          xp?: number
        }
        Relationships: [
          {
            foreignKeyName: "path_milestones_path_key_fkey"
            columns: ["path_key"]
            isOneToOne: false
            referencedRelation: "paths"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "path_milestones_unlock_key_fkey"
            columns: ["unlock_key"]
            isOneToOne: false
            referencedRelation: "unlock_definitions"
            referencedColumns: ["key"]
          },
        ]
      }
      path_tasks: {
        Row: {
          created_at: string
          description: Json | null
          id: string
          note_template: string | null
          path_milestone_id: string
          position: number
          title: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: Json | null
          id?: string
          note_template?: string | null
          path_milestone_id: string
          position: number
          title: NonNullable<Json>
        }
        Update: {
          created_at?: string
          description?: Json | null
          id?: string
          note_template?: string | null
          path_milestone_id?: string
          position?: number
          title?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "path_tasks_path_milestone_id_fkey"
            columns: ["path_milestone_id"]
            isOneToOne: false
            referencedRelation: "path_milestones"
            referencedColumns: ["id"]
          },
        ]
      }
      paths: {
        Row: {
          created_at: string
          description: NonNullable<Json>
          icon: string
          industries: string[]
          key: string
          name: NonNullable<Json>
          position: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: NonNullable<Json>
          icon: string
          industries?: string[]
          key: string
          name: NonNullable<Json>
          position?: number
        }
        Update: {
          created_at?: string
          description?: NonNullable<Json>
          icon?: string
          industries?: string[]
          key?: string
          name?: NonNullable<Json>
          position?: number
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          billing: string | null
          created_at: string
          currency: string
          id: string
          invoice_url: string | null
          paid_at: string
          period_end: string | null
          period_start: string | null
          plan_key: string | null
          provider: string | null
          provider_ref: string | null
          provider_synced_at: string | null
          status: string
          stripe_mode: string
          subscription_id: string | null
          user_id: string
          vat_amount: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          billing?: string | null
          created_at?: string
          currency: string
          id?: string
          invoice_url?: string | null
          paid_at?: string
          period_end?: string | null
          period_start?: string | null
          plan_key?: string | null
          provider?: string | null
          provider_ref?: string | null
          provider_synced_at?: string | null
          status: string
          stripe_mode?: string
          subscription_id?: string | null
          user_id: string
          vat_amount?: number
        }
        Update: {
          amount?: number
          billing?: string | null
          created_at?: string
          currency?: string
          id?: string
          invoice_url?: string | null
          paid_at?: string
          period_end?: string | null
          period_start?: string | null
          plan_key?: string | null
          provider?: string | null
          provider_ref?: string | null
          provider_synced_at?: string | null
          status?: string
          stripe_mode?: string
          subscription_id?: string | null
          user_id?: string
          vat_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_stages: {
        Row: {
          color: string
          created_at: string
          deposit_percent: number
          id: string
          is_lost: boolean
          is_won: boolean
          name: string
          position: number
          system_key: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          deposit_percent?: number
          id?: string
          is_lost?: boolean
          is_won?: boolean
          name: string
          position?: number
          system_key?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          deposit_percent?: number
          id?: string
          is_lost?: boolean
          is_won?: boolean
          name?: string
          position?: number
          system_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      plan_catalog_versions: {
        Row: {
          add_ons: Json | null
          created_at: string
          created_by: string | null
          id: string
          payload: NonNullable<Json>
          published_at: string | null
          published_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          add_ons?: Json | null
          created_at?: string
          created_by?: string | null
          id?: string
          payload: NonNullable<Json>
          published_at?: string | null
          published_by?: string | null
          status: string
        }
        Update: {
          add_ons?: Json | null
          created_at?: string
          created_by?: string | null
          id?: string
          payload?: NonNullable<Json>
          published_at?: string | null
          published_by?: string | null
          status?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          ai_calls_limit: number
          created_at: string
          daily_generation_limit: number
          email_lookups_limit: number | null
          file_uploads_limit: number
          id: string
          included_workers: number
          is_default: boolean
          key: string
          monthly_generation_limit: number
          name: string
          per_worker: Json | null
          scheduler_types_limit: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_calls_limit: number
          created_at?: string
          daily_generation_limit: number
          email_lookups_limit?: number | null
          file_uploads_limit: number
          id?: string
          included_workers?: number
          is_default?: boolean
          key: string
          monthly_generation_limit: number
          name: string
          per_worker?: Json | null
          scheduler_types_limit?: number | null
          updated_at?: string
        }
        Update: {
          ai_calls_limit?: number
          created_at?: string
          daily_generation_limit?: number
          email_lookups_limit?: number | null
          file_uploads_limit?: number
          id?: string
          included_workers?: number
          is_default?: boolean
          key?: string
          monthly_generation_limit?: number
          name?: string
          per_worker?: Json | null
          scheduler_types_limit?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      presence_last_seen: {
        Row: {
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      price_list_items: {
        Row: {
          archived_at: string | null
          code: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          position: number
          price_list_id: string
          unit: string
          unit_price: number
          updated_at: string
          user_id: string
          vat_rate: number | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          position?: number
          price_list_id: string
          unit?: string
          unit_price?: number
          updated_at?: string
          user_id: string
          vat_rate?: number | null
        }
        Update: {
          archived_at?: string | null
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          position?: number
          price_list_id?: string
          unit?: string
          unit_price?: number
          updated_at?: string
          user_id?: string
          vat_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "price_list_items_list_fkey"
            columns: ["price_list_id", "user_id"]
            isOneToOne: false
            referencedRelation: "price_lists"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      price_lists: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          currency: string
          id: string
          name: string
          note: string | null
          position: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          name: string
          note?: string | null
          position?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          name?: string
          note?: string | null
          position?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          company_logo_url: string | null
          company_name: string | null
          created_at: string
          display_name: string | null
          feedback_last_at: string | null
          id: string
          industry: string | null
          is_internal: boolean
          last_daily_brief_on: string | null
          marketing_consent_at: string | null
          mcp_nudge_dismissed_at: string | null
          mcp_nudge_shown_at: string | null
          mode: string
          notes_intro_seen_at: string | null
          nps_asked_at: string | null
          nps_dismiss_streak: number
          nps_snoozed_until: string | null
          onboarding_completed_at: string | null
          path_key: string | null
          public_id: string | null
          seen_level: number
          terms_accepted_at: string | null
          terms_version: string | null
          tour_completed_at: string | null
          tutorial: Json | null
          updated_at: string
          username: string
          username_changed_at: string | null
          username_generated: boolean
          username_notice_pending: boolean
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          company_logo_url?: string | null
          company_name?: string | null
          created_at?: string
          display_name?: string | null
          feedback_last_at?: string | null
          id: string
          industry?: string | null
          is_internal?: boolean
          last_daily_brief_on?: string | null
          marketing_consent_at?: string | null
          mcp_nudge_dismissed_at?: string | null
          mcp_nudge_shown_at?: string | null
          mode?: string
          notes_intro_seen_at?: string | null
          nps_asked_at?: string | null
          nps_dismiss_streak?: number
          nps_snoozed_until?: string | null
          onboarding_completed_at?: string | null
          path_key?: string | null
          public_id?: string | null
          seen_level?: number
          terms_accepted_at?: string | null
          terms_version?: string | null
          tour_completed_at?: string | null
          tutorial?: Json | null
          updated_at?: string
          username: string
          username_changed_at?: string | null
          username_generated?: boolean
          username_notice_pending?: boolean
        }
        Update: {
          avatar_url?: string | null
          company_logo_url?: string | null
          company_name?: string | null
          created_at?: string
          display_name?: string | null
          feedback_last_at?: string | null
          id?: string
          industry?: string | null
          is_internal?: boolean
          last_daily_brief_on?: string | null
          marketing_consent_at?: string | null
          mcp_nudge_dismissed_at?: string | null
          mcp_nudge_shown_at?: string | null
          mode?: string
          notes_intro_seen_at?: string | null
          nps_asked_at?: string | null
          nps_dismiss_streak?: number
          nps_snoozed_until?: string | null
          onboarding_completed_at?: string | null
          path_key?: string | null
          public_id?: string | null
          seen_level?: number
          terms_accepted_at?: string | null
          terms_version?: string | null
          tour_completed_at?: string | null
          tutorial?: Json | null
          updated_at?: string
          username?: string
          username_changed_at?: string | null
          username_generated?: boolean
          username_notice_pending?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "profiles_path_key_fkey"
            columns: ["path_key"]
            isOneToOne: false
            referencedRelation: "paths"
            referencedColumns: ["key"]
          },
        ]
      }
      promo_codes: {
        Row: {
          active: boolean
          benefit: string
          benefit_value: number
          code: string
          commission_percent_first: number
          created_at: string
          created_by: string | null
          id: string
          kind: string
          max_uses: number | null
          partner_email: string | null
          partner_name: string
          partner_note: string | null
          updated_at: string
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          benefit: string
          benefit_value: number
          code: string
          commission_percent_first?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          max_uses?: number | null
          partner_email?: string | null
          partner_name: string
          partner_note?: string | null
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          active?: boolean
          benefit?: string
          benefit_value?: number
          code?: string
          commission_percent_first?: number
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          max_uses?: number | null
          partner_email?: string | null
          partner_name?: string
          partner_note?: string | null
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: []
      }
      promo_redemptions: {
        Row: {
          benefit: string
          benefit_value: number
          code_id: string
          commission_percent_first: number
          id: string
          redeemed_at: string
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          benefit: string
          benefit_value: number
          code_id: string
          commission_percent_first: number
          id?: string
          redeemed_at?: string
          source: string
          user_id: string
        }
        Update: {
          benefit?: string
          benefit_value?: number
          code_id?: string
          commission_percent_first?: number
          id?: string
          redeemed_at?: string
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promo_redemptions_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "promo_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      prospecting_segments: {
        Row: {
          actor_id: string | null
          created_at: string
          end_reason: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at: string | null
          id: string
          started_at: string
          updated_at: string
          user_id: string
          prospecting_effective_end: string | null
          prospecting_last_activity_at: string | null
        }
        ComputedFields:
          | "prospecting_effective_end"
          | "prospecting_last_activity_at"
        Insert: {
          actor_id?: string | null
          created_at?: string
          end_reason?: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at?: string | null
          id?: string
          started_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          end_reason?: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at?: string | null
          id?: string
          started_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      recurring_payments: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          currency: string
          description: string
          due_day: number | null
          ends_on: string | null
          frequency: Database["public"]["Enums"]["recurring_frequency"]
          id: string
          is_active: boolean
          last_generated_on: string | null
          next_due_on: string
          type: Database["public"]["Enums"]["transaction_type"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string | null
          created_at?: string
          currency?: string
          description: string
          due_day?: number | null
          ends_on?: string | null
          frequency: Database["public"]["Enums"]["recurring_frequency"]
          id?: string
          is_active?: boolean
          last_generated_on?: string | null
          next_due_on: string
          type: Database["public"]["Enums"]["transaction_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          currency?: string
          description?: string
          due_day?: number | null
          ends_on?: string | null
          frequency?: Database["public"]["Enums"]["recurring_frequency"]
          id?: string
          is_active?: boolean
          last_generated_on?: string | null
          next_due_on?: string
          type?: Database["public"]["Enums"]["transaction_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      reward_drafts: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          tree: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          tree?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          tree?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      reward_entries: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          corrects_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          id: string
          note: string | null
          occurred_at: string
          once: boolean
          paid_at: string | null
          payout_id: string | null
          reversed_at: string | null
          rule_id: string | null
          rule_kind: string
          source_id: string | null
          source_kind: string
          space_id: string
          status: string
          subject_id: string | null
          updated_at: string
          worker_id: string
          worker_ref: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_at?: string | null
          approved_by?: string | null
          corrects_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: string
          id?: string
          note?: string | null
          occurred_at?: string
          once?: boolean
          paid_at?: string | null
          payout_id?: string | null
          reversed_at?: string | null
          rule_id?: string | null
          rule_kind: string
          source_id?: string | null
          source_kind: string
          space_id: string
          status?: string
          subject_id?: string | null
          updated_at?: string
          worker_id: string
          worker_ref?: never
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          corrects_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          note?: string | null
          occurred_at?: string
          once?: boolean
          paid_at?: string | null
          payout_id?: string | null
          reversed_at?: string | null
          rule_id?: string | null
          rule_kind?: string
          source_id?: string | null
          source_kind?: string
          space_id?: string
          status?: string
          subject_id?: string | null
          updated_at?: string
          worker_id?: string
          worker_ref?: never
        }
        Relationships: [
          {
            foreignKeyName: "reward_entries_corrects_id_fkey"
            columns: ["corrects_id"]
            isOneToOne: false
            referencedRelation: "reward_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_entries_payout_fkey"
            columns: ["payout_id", "space_id"]
            isOneToOne: false
            referencedRelation: "reward_payouts"
            referencedColumns: ["id", "space_id"]
          },
          {
            foreignKeyName: "reward_entries_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "reward_plan_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_entries_worker_fkey"
            columns: ["worker_ref", "space_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      reward_payouts: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          entries: number
          id: string
          note: string | null
          paid_at: string
          period_from: string | null
          period_to: string | null
          space_id: string
          total: number
          transaction_id: string | null
          worker_id: string
          worker_ref: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency: string
          entries?: number
          id?: string
          note?: string | null
          paid_at?: string
          period_from?: string | null
          period_to?: string | null
          space_id: string
          total: number
          transaction_id?: string | null
          worker_id: string
          worker_ref?: never
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          entries?: number
          id?: string
          note?: string | null
          paid_at?: string
          period_from?: string | null
          period_to?: string | null
          space_id?: string
          total?: number
          transaction_id?: string | null
          worker_id?: string
          worker_ref?: never
        }
        Relationships: [
          {
            foreignKeyName: "reward_payouts_transaction_fkey"
            columns: ["transaction_id", "space_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "reward_payouts_worker_fkey"
            columns: ["worker_ref", "space_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      reward_plan_rules: {
        Row: {
          active: boolean
          amount: number | null
          cap_per_period: number | null
          created_at: string
          definition: Json | null
          filter: NonNullable<Json>
          id: string
          kind: string
          percent: number | null
          plan_id: string
          position: number
          space_id: string
          unit: string
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount?: number | null
          cap_per_period?: number | null
          created_at?: string
          definition?: Json | null
          filter?: NonNullable<Json>
          id?: string
          kind: string
          percent?: number | null
          plan_id: string
          position?: number
          space_id: string
          unit?: string
          updated_at?: string
          worker_id: string
        }
        Update: {
          active?: boolean
          amount?: number | null
          cap_per_period?: number | null
          created_at?: string
          definition?: Json | null
          filter?: NonNullable<Json>
          id?: string
          kind?: string
          percent?: number | null
          plan_id?: string
          position?: number
          space_id?: string
          unit?: string
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reward_plan_rules_plan_fkey"
            columns: ["plan_id", "space_id"]
            isOneToOne: false
            referencedRelation: "reward_plans"
            referencedColumns: ["id", "space_id"]
          },
        ]
      }
      reward_plans: {
        Row: {
          active_from: string | null
          active_to: string | null
          approval: string
          created_at: string
          created_by: string | null
          currency: string
          id: string
          name: string
          notes: string | null
          space_id: string
          updated_at: string
          worker_id: string
          worker_ref: string | null
          reward_status_for: string | null
        }
        ComputedFields: "reward_status_for"
        Insert: {
          active_from?: string | null
          active_to?: string | null
          approval?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          name?: string
          notes?: string | null
          space_id: string
          updated_at?: string
          worker_id: string
          worker_ref?: never
        }
        Update: {
          active_from?: string | null
          active_to?: string | null
          approval?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          name?: string
          notes?: string | null
          space_id?: string
          updated_at?: string
          worker_id?: string
          worker_ref?: never
        }
        Relationships: [
          {
            foreignKeyName: "reward_plans_worker_fkey"
            columns: ["worker_ref", "space_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      reward_rules: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          owner_id: string
          rules: NonNullable<Json>
          updated_at: string
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          owner_id: string
          rules?: NonNullable<Json>
          updated_at?: string
          worker_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          owner_id?: string
          rules?: NonNullable<Json>
          updated_at?: string
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reward_rules_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      sales_analyses: {
        Row: {
          content: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      satisfaction_responses: {
        Row: {
          created_at: string
          id: string
          improve: string | null
          liked: string | null
          satisfaction: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          improve?: string | null
          liked?: string | null
          satisfaction: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          improve?: string | null
          liked?: string | null
          satisfaction?: number
          user_id?: string
        }
        Relationships: []
      }
      scheduler_busy_cache: {
        Row: {
          busy: NonNullable<Json>
          calendar_id: string
          fetched_at: string
          user_id: string
          window_from: string
          window_to: string
        }
        ComputedFields: never
        Insert: {
          busy?: NonNullable<Json>
          calendar_id: string
          fetched_at?: string
          user_id: string
          window_from: string
          window_to: string
        }
        Update: {
          busy?: NonNullable<Json>
          calendar_id?: string
          fetched_at?: string
          user_id?: string
          window_from?: string
          window_to?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduler_busy_cache_calendar_id_fkey"
            columns: ["calendar_id"]
            isOneToOne: true
            referencedRelation: "calendar_connection_calendars"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduler_profiles: {
        Row: {
          bio: string | null
          calendar_sources: Json | null
          created_at: string
          display_name: string | null
          handle: string
          headline: string | null
          id: string
          setup_done_at: string | null
          space_id: string
          time_zone: string
          updated_at: string
          user_id: string
          video_link: string | null
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          calendar_sources?: Json | null
          created_at?: string
          display_name?: string | null
          handle?: string
          headline?: string | null
          id?: string
          setup_done_at?: string | null
          space_id: string
          time_zone?: string
          updated_at?: string
          user_id: string
          video_link?: string | null
        }
        Update: {
          bio?: string | null
          calendar_sources?: Json | null
          created_at?: string
          display_name?: string | null
          handle?: string
          headline?: string | null
          id?: string
          setup_done_at?: string | null
          space_id?: string
          time_zone?: string
          updated_at?: string
          user_id?: string
          video_link?: string | null
        }
        Relationships: []
      }
      scheduler_rate_events: {
        Row: {
          client_hash: string
          created_at: string
          id: number
          kind: string
        }
        ComputedFields: never
        Insert: {
          client_hash: string
          created_at?: string
          id?: never
          kind: string
        }
        Update: {
          client_hash?: string
          created_at?: string
          id?: never
          kind?: string
        }
        Relationships: []
      }
      server_via_keys: {
        Row: {
          created_at: string
          id: number
          secret: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          secret: string
        }
        Update: {
          created_at?: string
          id?: number
          secret?: string
        }
        Relationships: []
      }
      signup_attribution: {
        Row: {
          channel: string
          country: string | null
          created_at: string
          device: string | null
          first_touch_at: string | null
          landing_page: string | null
          link_code: string | null
          promo_code: string | null
          referrer_domain: string | null
          user_id: string
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        ComputedFields: never
        Insert: {
          channel?: string
          country?: string | null
          created_at?: string
          device?: string | null
          first_touch_at?: string | null
          landing_page?: string | null
          link_code?: string | null
          promo_code?: string | null
          referrer_domain?: string | null
          user_id: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          channel?: string
          country?: string | null
          created_at?: string
          device?: string | null
          first_touch_at?: string | null
          landing_page?: string | null
          link_code?: string | null
          promo_code?: string | null
          referrer_domain?: string | null
          user_id?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: []
      }
      signup_code_attempts: {
        Row: {
          account_hash: string | null
          created_at: string
          id: number
          ip_hash: string
          kind: string
          stage: string
        }
        ComputedFields: never
        Insert: {
          account_hash?: string | null
          created_at?: string
          id?: never
          ip_hash: string
          kind: string
          stage: string
        }
        Update: {
          account_hash?: string | null
          created_at?: string
          id?: never
          ip_hash?: string
          kind?: string
          stage?: string
        }
        Relationships: []
      }
      space_tutorials: {
        Row: {
          created_at: string
          known_sections: string[] | null
          space_id: string
          state: Json | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          known_sections?: string[] | null
          space_id: string
          state?: Json | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          known_sections?: string[] | null
          space_id?: string
          state?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      spaces: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string
          id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by: string
          id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
        }
        Relationships: []
      }
      stripe_events: {
        Row: {
          attempts: number
          claimed_at: string | null
          detail: NonNullable<Json>
          event_created: string
          event_id: string
          id: string
          outcome: string | null
          processed_at: string | null
          received_at: string
          stripe_mode: string
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string | null
          detail?: NonNullable<Json>
          event_created: string
          event_id: string
          id?: string
          outcome?: string | null
          processed_at?: string | null
          received_at?: string
          stripe_mode?: string
          type: string
          user_id?: string | null
        }
        Update: {
          attempts?: number
          claimed_at?: string | null
          detail?: NonNullable<Json>
          event_created?: string
          event_id?: string
          id?: string
          outcome?: string | null
          processed_at?: string | null
          received_at?: string
          stripe_mode?: string
          type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          add_ons: string[]
          billing: string
          cancel_at_period_end: boolean
          cancel_note: string | null
          cancel_reason: string | null
          cancel_requested_at: string | null
          chosen_at: string | null
          chosen_billing: string | null
          chosen_plan_key: string | null
          created_at: string
          current_period_end: string | null
          current_period_start: string
          id: string
          plan_key: string
          provider: string | null
          provider_ref: string | null
          provider_synced_at: string | null
          scheduled_at: string | null
          scheduled_billing: string | null
          scheduled_plan_key: string | null
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_amount: number | null
          stripe_currency: string | null
          stripe_mode: string | null
          trial_ends_at: string | null
          updated_at: string
          user_id: string
          via_worker_invite: boolean
        }
        ComputedFields: never
        Insert: {
          add_ons?: string[]
          billing?: string
          cancel_at_period_end?: boolean
          cancel_note?: string | null
          cancel_reason?: string | null
          cancel_requested_at?: string | null
          chosen_at?: string | null
          chosen_billing?: string | null
          chosen_plan_key?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string
          id?: string
          plan_key: string
          provider?: string | null
          provider_ref?: string | null
          provider_synced_at?: string | null
          scheduled_at?: string | null
          scheduled_billing?: string | null
          scheduled_plan_key?: string | null
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_amount?: number | null
          stripe_currency?: string | null
          stripe_mode?: string | null
          trial_ends_at?: string | null
          updated_at?: string
          user_id: string
          via_worker_invite?: boolean
        }
        Update: {
          add_ons?: string[]
          billing?: string
          cancel_at_period_end?: boolean
          cancel_note?: string | null
          cancel_reason?: string | null
          cancel_requested_at?: string | null
          chosen_at?: string | null
          chosen_billing?: string | null
          chosen_plan_key?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string
          id?: string
          plan_key?: string
          provider?: string | null
          provider_ref?: string | null
          provider_synced_at?: string | null
          scheduled_at?: string | null
          scheduled_billing?: string | null
          scheduled_plan_key?: string | null
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_amount?: number | null
          stripe_currency?: string | null
          stripe_mode?: string | null
          trial_ends_at?: string | null
          updated_at?: string
          user_id?: string
          via_worker_invite?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_key_fkey"
            columns: ["plan_key"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "subscriptions_scheduled_plan_key_fkey"
            columns: ["scheduled_plan_key"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["key"]
          },
        ]
      }
      task_attachments: {
        Row: {
          comment_id: string | null
          created_at: string
          created_by: string | null
          id: string
          mime: string
          name: string
          path: string
          size_bytes: number
          space_id: string
          task_id: string
          task_kind: string
          via: string
          via_client: string | null
        }
        ComputedFields: never
        Insert: {
          comment_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          mime: string
          name: string
          path: string
          size_bytes: number
          space_id: string
          task_id: string
          task_kind: string
          via?: string
          via_client?: string | null
        }
        Update: {
          comment_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          mime?: string
          name?: string
          path?: string
          size_bytes?: number
          space_id?: string
          task_id?: string
          task_kind?: string
          via?: string
          via_client?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_attachments_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "task_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          mentions: string[]
          needs_action: boolean
          resolved_at: string | null
          resolved_by: string | null
          space_id: string
          task_id: string
          task_kind: string
          via: string
          via_client: string | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          body?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          mentions?: string[]
          needs_action?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          space_id: string
          task_id: string
          task_kind: string
          via?: string
          via_client?: string | null
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          mentions?: string[]
          needs_action?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
          space_id?: string
          task_id?: string
          task_kind?: string
          via?: string
          via_client?: string | null
        }
        Relationships: []
      }
      task_dependencies: {
        Row: {
          blocked_id: string
          blocked_kind: string
          blocker_id: string
          blocker_kind: string
          created_at: string
          created_by: string | null
          id: string
          space_id: string
          via: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocked_kind: string
          blocker_id: string
          blocker_kind: string
          created_at?: string
          created_by?: string | null
          id?: string
          space_id: string
          via?: string
        }
        Update: {
          blocked_id?: string
          blocked_kind?: string
          blocker_id?: string
          blocker_kind?: string
          created_at?: string
          created_by?: string | null
          id?: string
          space_id?: string
          via?: string
        }
        Relationships: []
      }
      task_links: {
        Row: {
          comment_id: string | null
          created_at: string
          created_by: string | null
          id: string
          link_kind: string
          space_id: string
          task_id: string
          task_kind: string
          title: string | null
          url: string
          via: string
          via_client: string | null
        }
        ComputedFields: never
        Insert: {
          comment_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          link_kind?: string
          space_id: string
          task_id: string
          task_kind: string
          title?: string | null
          url: string
          via?: string
          via_client?: string | null
        }
        Update: {
          comment_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          link_kind?: string
          space_id?: string
          task_id?: string
          task_kind?: string
          title?: string | null
          url?: string
          via?: string
          via_client?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_links_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "task_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      task_reads: {
        Row: {
          seen_at: string
          task_id: string
          task_kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          seen_at?: string
          task_id: string
          task_kind: string
          user_id: string
        }
        Update: {
          seen_at?: string
          task_id?: string
          task_kind?: string
          user_id?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assigned_at: string | null
          assigned_by: string | null
          assignee_id: string | null
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_via: string
          created_via_client: string | null
          description: string | null
          due_date: string | null
          id: string
          is_demo: boolean
          milestone_id: string
          parent_task_id: string | null
          position: number
          reward_amount: number | null
          reward_currency: string | null
          status: Database["public"]["Enums"]["task_status"]
          template_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          assigned_by?: string | null
          assignee_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_demo?: boolean
          milestone_id: string
          parent_task_id?: string | null
          position?: number
          reward_amount?: number | null
          reward_currency?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          template_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_at?: string | null
          assigned_by?: string | null
          assignee_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_demo?: boolean
          milestone_id?: string
          parent_task_id?: string | null
          position?: number
          reward_amount?: number | null
          reward_currency?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          template_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_milestone_id_user_id_fkey"
            columns: ["milestone_id", "user_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id", "user_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "tasks_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "path_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tracked_link_clicks: {
        Row: {
          clicks: number
          day: string
          link_id: string
        }
        ComputedFields: never
        Insert: {
          clicks?: number
          day: string
          link_id: string
        }
        Update: {
          clicks?: number
          day?: string
          link_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tracked_link_clicks_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
        ]
      }
      tracked_links: {
        Row: {
          campaign: string
          channel: string
          code: string
          content: string | null
          created_at: string
          created_by: string | null
          id: string
          target_path: string
        }
        ComputedFields: never
        Insert: {
          campaign: string
          channel: string
          code: string
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          target_path?: string
        }
        Update: {
          campaign?: string
          channel?: string
          code?: string
          content?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          target_path?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          currency: string
          deal_id: string | null
          description: string | null
          id: string
          invoice_id: string | null
          needs_review: boolean
          occurred_on: string
          recurring_payment_id: string | null
          source: Database["public"]["Enums"]["transaction_source"]
          type: Database["public"]["Enums"]["transaction_type"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string | null
          created_at?: string
          currency?: string
          deal_id?: string | null
          description?: string | null
          id?: string
          invoice_id?: string | null
          needs_review?: boolean
          occurred_on: string
          recurring_payment_id?: string | null
          source?: Database["public"]["Enums"]["transaction_source"]
          type: Database["public"]["Enums"]["transaction_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          currency?: string
          deal_id?: string | null
          description?: string | null
          id?: string
          invoice_id?: string | null
          needs_review?: boolean
          occurred_on?: string
          recurring_payment_id?: string | null
          source?: Database["public"]["Enums"]["transaction_source"]
          type?: Database["public"]["Enums"]["transaction_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_deal_id_fkey"
            columns: ["deal_id", "user_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_invoice_id_fkey"
            columns: ["invoice_id", "user_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "transactions_recurring_payment_id_fkey"
            columns: ["recurring_payment_id", "user_id"]
            isOneToOne: false
            referencedRelation: "recurring_payments"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      trash_items: {
        Row: {
          deleted_at: string
          id: string
          kind: string
          record_id: string
          records: Json | null
          restored_at: string | null
          space_id: string
          title: string | null
          user_id: string
          via: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          id?: string
          kind: string
          record_id: string
          records?: Json | null
          restored_at?: string | null
          space_id: string
          title?: string | null
          user_id: string
          via?: string
        }
        Update: {
          deleted_at?: string
          id?: string
          kind?: string
          record_id?: string
          records?: Json | null
          restored_at?: string | null
          space_id?: string
          title?: string | null
          user_id?: string
          via?: string
        }
        Relationships: []
      }
      tutorial_demo_rows: {
        Row: {
          created_at: string
          kind: string
          row_id: string
          space_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          row_id: string
          space_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          row_id?: string
          space_id?: string
          user_id?: string
        }
        Relationships: []
      }
      unlock_definitions: {
        Row: {
          created_at: string
          description: NonNullable<Json>
          icon: string
          key: string
          kind: string
          name: NonNullable<Json>
          position: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: NonNullable<Json>
          icon: string
          key: string
          kind: string
          name: NonNullable<Json>
          position?: number
        }
        Update: {
          created_at?: string
          description?: NonNullable<Json>
          icon?: string
          key?: string
          kind?: string
          name?: NonNullable<Json>
          position?: number
        }
        Relationships: []
      }
      unlocks: {
        Row: {
          created_at: string
          id: string
          key: string
          seen_at: string | null
          unlocked_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          seen_at?: string | null
          unlocked_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          seen_at?: string | null
          unlocked_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      usage_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          message: string | null
          metadata: NonNullable<Json>
          quantity: number
          success: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          quantity?: number
          success?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          quantity?: number
          success?: boolean
          user_id?: string
        }
        Relationships: []
      }
      user_achievements: {
        Row: {
          achievement_key: string
          earned_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          achievement_key: string
          earned_at?: string
          user_id: string
        }
        Update: {
          achievement_key?: string
          earned_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_achievements_achievement_key_fkey"
            columns: ["achievement_key"]
            isOneToOne: false
            referencedRelation: "achievements"
            referencedColumns: ["key"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          level: string | null
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          level?: string | null
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          level?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_settings: {
        Row: {
          animations_enabled: boolean
          calendar_owner_sees_busy: boolean
          chat_email_notifications: boolean
          chat_sound: boolean
          cold_calling_deal_stage_id: string | null
          country_code: string
          created_at: string
          currency: string
          custom_theme_id: string | null
          daily_call_goal: number
          date_format: string
          first_day_of_week: number
          generate_find_emails: boolean
          guide_offers: boolean
          guide_seen: string[]
          id: string
          jarvis_frequency: string
          jarvis_proactive: boolean
          jarvis_quiet_from: number | null
          jarvis_quiet_to: number | null
          locale: string
          milestone_default_access: string
          motion_level: string
          nav_prefs: NonNullable<Json>
          number_format: string
          recent_search_items: NonNullable<Json>
          recent_searches: string[]
          reengage_after_months: number
          show_online: boolean
          sidebar_collapsed: boolean
          sound_enabled: boolean
          task_email_mentions: string
          task_email_other: string
          theme: string
          theme_override_until: string | null
          theme_schedule: Json | null
          time_format: string
          timezone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          animations_enabled?: boolean
          calendar_owner_sees_busy?: boolean
          chat_email_notifications?: boolean
          chat_sound?: boolean
          cold_calling_deal_stage_id?: string | null
          country_code?: string
          created_at?: string
          currency?: string
          custom_theme_id?: string | null
          daily_call_goal?: number
          date_format?: string
          first_day_of_week?: number
          generate_find_emails?: boolean
          guide_offers?: boolean
          guide_seen?: string[]
          id?: string
          jarvis_frequency?: string
          jarvis_proactive?: boolean
          jarvis_quiet_from?: number | null
          jarvis_quiet_to?: number | null
          locale?: string
          milestone_default_access?: string
          motion_level?: string
          nav_prefs?: NonNullable<Json>
          number_format?: string
          recent_search_items?: NonNullable<Json>
          recent_searches?: string[]
          reengage_after_months?: number
          show_online?: boolean
          sidebar_collapsed?: boolean
          sound_enabled?: boolean
          task_email_mentions?: string
          task_email_other?: string
          theme?: string
          theme_override_until?: string | null
          theme_schedule?: Json | null
          time_format?: string
          timezone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          animations_enabled?: boolean
          calendar_owner_sees_busy?: boolean
          chat_email_notifications?: boolean
          chat_sound?: boolean
          cold_calling_deal_stage_id?: string | null
          country_code?: string
          created_at?: string
          currency?: string
          custom_theme_id?: string | null
          daily_call_goal?: number
          date_format?: string
          first_day_of_week?: number
          generate_find_emails?: boolean
          guide_offers?: boolean
          guide_seen?: string[]
          id?: string
          jarvis_frequency?: string
          jarvis_proactive?: boolean
          jarvis_quiet_from?: number | null
          jarvis_quiet_to?: number | null
          locale?: string
          milestone_default_access?: string
          motion_level?: string
          nav_prefs?: NonNullable<Json>
          number_format?: string
          recent_search_items?: NonNullable<Json>
          recent_searches?: string[]
          reengage_after_months?: number
          show_online?: boolean
          sidebar_collapsed?: boolean
          sound_enabled?: boolean
          task_email_mentions?: string
          task_email_other?: string
          theme?: string
          theme_override_until?: string | null
          theme_schedule?: Json | null
          time_format?: string
          timezone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_settings_cold_calling_deal_stage_id_fkey"
            columns: ["cold_calling_deal_stage_id"]
            isOneToOne: false
            referencedRelation: "pipeline_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_settings_custom_theme_id_fkey"
            columns: ["custom_theme_id"]
            isOneToOne: false
            referencedRelation: "custom_themes"
            referencedColumns: ["id"]
          },
        ]
      }
      username_reservations: {
        Row: {
          created_at: string
          reserved_until: string
          user_id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          reserved_until: string
          user_id: string
          username: string
        }
        Update: {
          created_at?: string
          reserved_until?: string
          user_id?: string
          username?: string
        }
        Relationships: []
      }
      waitlist: {
        Row: {
          channel: string | null
          confirm_sent_at: string | null
          confirm_token_hash: string | null
          confirmed_at: string | null
          country: string | null
          created_at: string
          device: string | null
          email: string
          first_touch_at: string | null
          id: string
          invite_promo_code: string | null
          invited_at: string | null
          landing_page: string | null
          link_code: string | null
          locale: string
          promo_code: string | null
          referrer_domain: string | null
          source: string
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        ComputedFields: never
        Insert: {
          channel?: string | null
          confirm_sent_at?: string | null
          confirm_token_hash?: string | null
          confirmed_at?: string | null
          country?: string | null
          created_at?: string
          device?: string | null
          email: string
          first_touch_at?: string | null
          id?: string
          invite_promo_code?: string | null
          invited_at?: string | null
          landing_page?: string | null
          link_code?: string | null
          locale?: string
          promo_code?: string | null
          referrer_domain?: string | null
          source?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          channel?: string | null
          confirm_sent_at?: string | null
          confirm_token_hash?: string | null
          confirmed_at?: string | null
          country?: string | null
          created_at?: string
          device?: string | null
          email?: string
          first_touch_at?: string | null
          id?: string
          invite_promo_code?: string | null
          invited_at?: string | null
          landing_page?: string | null
          link_code?: string | null
          locale?: string
          promo_code?: string | null
          referrer_domain?: string | null
          source?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: []
      }
      work_sessions: {
        Row: {
          created_at: string
          end_reason: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at: string | null
          id: string
          note: string | null
          owner_id: string
          started_at: string
          updated_at: string
          worker_id: string
          work_session_effective_end: string | null
          work_session_last_activity_at: string | null
        }
        ComputedFields:
          | "work_session_effective_end"
          | "work_session_last_activity_at"
        Insert: {
          created_at?: string
          end_reason?: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at?: string | null
          id?: string
          note?: string | null
          owner_id: string
          started_at?: string
          updated_at?: string
          worker_id: string
        }
        Update: {
          created_at?: string
          end_reason?: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at?: string | null
          id?: string
          note?: string | null
          owner_id?: string
          started_at?: string
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_sessions_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_dashboard_widgets: {
        Row: {
          owner_id: string
          updated_at: string
          widgets: string[]
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          owner_id: string
          updated_at?: string
          widgets?: string[]
          worker_id: string
        }
        Update: {
          owner_id?: string
          updated_at?: string
          widgets?: string[]
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_dashboard_widgets_worker_fk"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_data_scopes: {
        Row: {
          contact_tables: string[] | null
          contacts_own: boolean
          created_at: string
          move_tables: string[] | null
          owner_id: string
          pipeline_stages: string[] | null
          refill_table: string | null
          refill_target: number | null
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          contact_tables?: string[] | null
          contacts_own?: boolean
          created_at?: string
          move_tables?: string[] | null
          owner_id?: string
          pipeline_stages?: string[] | null
          refill_table?: string | null
          refill_target?: number | null
          updated_at?: string
          worker_id: string
        }
        Update: {
          contact_tables?: string[] | null
          contacts_own?: boolean
          created_at?: string
          move_tables?: string[] | null
          owner_id?: string
          pipeline_stages?: string[] | null
          refill_table?: string | null
          refill_target?: number | null
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_data_scopes_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_documents: {
        Row: {
          created_at: string
          id: string
          mime: string
          name: string
          owner_id: string
          path: string
          size: number
          updated_at: string
          uploaded_by: string | null
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mime: string
          name: string
          owner_id: string
          path: string
          size: number
          updated_at?: string
          uploaded_by?: string | null
          worker_id: string
        }
        Update: {
          created_at?: string
          id?: string
          mime?: string
          name?: string
          owner_id?: string
          path?: string
          size?: number
          updated_at?: string
          uploaded_by?: string | null
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_documents_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_earnings: {
        Row: {
          amount: number
          approved_at: string | null
          basis: number | null
          created_at: string
          currency: string
          description: string | null
          id: string
          owner_id: string
          paid_at: string | null
          payment_id: string | null
          reward_rule_id: string | null
          source: Database["public"]["Enums"]["reward_trigger"] | null
          source_ref: string | null
          status: Database["public"]["Enums"]["earning_status"]
          updated_at: string
          work_session_id: string | null
          worker_id: string
          worker_task_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_at?: string | null
          basis?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          owner_id: string
          paid_at?: string | null
          payment_id?: string | null
          reward_rule_id?: string | null
          source?: Database["public"]["Enums"]["reward_trigger"] | null
          source_ref?: string | null
          status?: Database["public"]["Enums"]["earning_status"]
          updated_at?: string
          work_session_id?: string | null
          worker_id: string
          worker_task_id?: string | null
        }
        Update: {
          amount?: number
          approved_at?: string | null
          basis?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          owner_id?: string
          paid_at?: string | null
          payment_id?: string | null
          reward_rule_id?: string | null
          source?: Database["public"]["Enums"]["reward_trigger"] | null
          source_ref?: string | null
          status?: Database["public"]["Enums"]["earning_status"]
          updated_at?: string
          work_session_id?: string | null
          worker_id?: string
          worker_task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "worker_earnings_payment_id_fkey"
            columns: ["payment_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "worker_payments"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "worker_earnings_reward_rule_id_fkey"
            columns: ["reward_rule_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "reward_rules"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "worker_earnings_work_session_id_fkey"
            columns: ["work_session_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "work_sessions"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "worker_earnings_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "worker_earnings_worker_task_id_fkey"
            columns: ["worker_task_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "worker_tasks"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_group_members: {
        Row: {
          created_at: string
          group_id: string
          owner_id: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          owner_id?: string
          worker_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          owner_id?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_group_members_group_id_owner_id_fkey"
            columns: ["group_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "worker_groups"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "worker_group_members_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_groups: {
        Row: {
          color: string
          created_at: string
          description: string | null
          id: string
          name: string
          owner_id: string
          position: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          owner_id?: string
          position?: number
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          owner_id?: string
          position?: number
          updated_at?: string
        }
        Relationships: []
      }
      worker_invite_tombstones: {
        Row: {
          code: string
          ended_at: string
          expires_at: string
          owner_id: string
          reason: string
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          ended_at?: string
          expires_at: string
          owner_id: string
          reason: string
          worker_id?: string | null
        }
        Update: {
          code?: string
          ended_at?: string
          expires_at?: string
          owner_id?: string
          reason?: string
          worker_id?: string | null
        }
        Relationships: []
      }
      worker_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          code: string
          created_at: string
          declined_at: string | null
          email: string | null
          expires_at: string
          id: string
          invitee_id: string | null
          owner_id: string
          replaced_at: string | null
          replaced_by: string | null
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          code?: string
          created_at?: string
          declined_at?: string | null
          email?: string | null
          expires_at?: string
          id?: string
          invitee_id?: string | null
          owner_id: string
          replaced_at?: string | null
          replaced_by?: string | null
          updated_at?: string
          worker_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          code?: string
          created_at?: string
          declined_at?: string | null
          email?: string | null
          expires_at?: string
          id?: string
          invitee_id?: string | null
          owner_id?: string
          replaced_at?: string | null
          replaced_by?: string | null
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_invites_replaced_by_fkey"
            columns: ["replaced_by"]
            isOneToOne: false
            referencedRelation: "worker_invites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "worker_invites_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_nav_defaults: {
        Row: {
          created_at: string
          owner_id: string
          prefs: NonNullable<Json>
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          owner_id?: string
          prefs?: NonNullable<Json>
          updated_at?: string
          worker_id: string
        }
        Update: {
          created_at?: string
          owner_id?: string
          prefs?: NonNullable<Json>
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_nav_defaults_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          id: string
          note: string | null
          owner_id: string
          paid_at: string
          transaction_id: string | null
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          id?: string
          note?: string | null
          owner_id: string
          paid_at?: string
          transaction_id?: string | null
          updated_at?: string
          worker_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          id?: string
          note?: string | null
          owner_id?: string
          paid_at?: string
          transaction_id?: string | null
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_payments_transaction_id_fkey"
            columns: ["transaction_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "worker_payments_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_permission_grants: {
        Row: {
          action: string
          allowed: boolean
          created_at: string
          id: string
          owner_id: string
          section: string
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          allowed?: boolean
          created_at?: string
          id?: string
          owner_id?: string
          section: string
          updated_at?: string
          worker_id: string
        }
        Update: {
          action?: string
          allowed?: boolean
          created_at?: string
          id?: string
          owner_id?: string
          section?: string
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_permission_grants_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_permissions: {
        Row: {
          can_edit: boolean
          can_view: boolean
          created_at: string
          id: string
          owner_id: string
          section: Database["public"]["Enums"]["app_section"]
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          can_edit?: boolean
          can_view?: boolean
          created_at?: string
          id?: string
          owner_id: string
          section: Database["public"]["Enums"]["app_section"]
          updated_at?: string
          worker_id: string
        }
        Update: {
          can_edit?: boolean
          can_view?: boolean
          created_at?: string
          id?: string
          owner_id?: string
          section?: Database["public"]["Enums"]["app_section"]
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_permissions_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      worker_tasks: {
        Row: {
          assigned_by: string | null
          completed_at: string | null
          created_at: string
          created_via: string
          created_via_client: string | null
          description: string | null
          due_date: string | null
          id: string
          owner_id: string
          reward_amount: number | null
          reward_currency: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          completed_at?: string | null
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          owner_id: string
          reward_amount?: number | null
          reward_currency?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
          worker_id: string
        }
        Update: {
          assigned_by?: string | null
          completed_at?: string | null
          created_at?: string
          created_via?: string
          created_via_client?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          owner_id?: string
          reward_amount?: number | null
          reward_currency?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_tasks_worker_id_owner_id_fkey"
            columns: ["worker_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      workers: {
        Row: {
          avatar_url: string | null
          created_at: string
          description: string | null
          email: string | null
          first_name: string | null
          id: string
          job_title: string | null
          last_name: string | null
          manager_id: string | null
          name: string
          owner_id: string
          phone: string | null
          status: Database["public"]["Enums"]["worker_status"]
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          description?: string | null
          email?: string | null
          first_name?: string | null
          id?: string
          job_title?: string | null
          last_name?: string | null
          manager_id?: string | null
          name: string
          owner_id: string
          phone?: string | null
          status?: Database["public"]["Enums"]["worker_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          description?: string | null
          email?: string | null
          first_name?: string | null
          id?: string
          job_title?: string | null
          last_name?: string | null
          manager_id?: string | null
          name?: string
          owner_id?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["worker_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workers_manager_fk"
            columns: ["manager_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      xp_events: {
        Row: {
          created_at: string
          id: string
          idempotency_key: string
          kind: string
          metadata: NonNullable<Json>
          user_id: string
          xp: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          idempotency_key: string
          kind: string
          metadata?: NonNullable<Json>
          user_id: string
          xp: number
        }
        Update: {
          created_at?: string
          id?: string
          idempotency_key?: string
          kind?: string
          metadata?: NonNullable<Json>
          user_id?: string
          xp?: number
        }
        Relationships: []
      }
    }
    Views: {
      contact_list: {
        Row: {
          answers: Json | null
          assignee_ids: string[] | null
          city: string | null
          company_name: string | null
          created_at: string | null
          email: string | null
          email_source: string | null
          first_name: string | null
          id: string | null
          is_demo: boolean | null
          last_contact_at: string | null
          last_name: string | null
          owner_id: string | null
          owner_name: string | null
          phone: string | null
          phone_normalized: string | null
          search_name: string | null
          source: Database["public"]["Enums"]["contact_source"] | null
          table_id: string | null
          table_name: string | null
          user_id: string | null
          website: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      contact_table_counts: {
        Row: {
          contacts: number | null
          table_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "contact_table_entries_table_id_user_id_fkey"
            columns: ["table_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contact_tables"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      milestone_task_counts: {
        Row: {
          done: number | null
          milestone_id: string | null
          total: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tasks_milestone_id_user_id_fkey"
            columns: ["milestone_id", "user_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
    }
    Functions: {
      accept_worker_invite: {
        Args: { _code: string; _user_id: string }
        Returns: string
      }
      account_by_email: { Args: { _email: string }; Returns: string }
      account_by_public_id: { Args: { _public_id: string }; Returns: string }
      account_by_username: { Args: { _username: string }; Returns: string }
      account_deletion_blockers: { Args: { _user: string }; Returns: string[] }
      account_has_add_on: {
        Args: { _key: string; _user_id: string }
        Returns: boolean
      }
      account_has_own_plan: { Args: { _user_id: string }; Returns: boolean }
      account_notifications_read: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      account_prepare_deletion: { Args: { _user: string }; Returns: undefined }
      account_storage_objects: {
        Args: { _user: string }
        Returns: {
          bucket_id: string
          name: string
        }[]
      }
      active_members: {
        Args: { _space: string }
        Returns: {
          avatar_url: string
          is_owner: boolean
          job_title: string
          name: string
          user_id: string
          username: string
          worker_id: string
        }[]
      }
      activity_add: {
        Args: {
          _kind: string
          _object: string
          _space: string
          _summary: Json
          _verb: string
        }
        Returns: undefined
      }
      activity_contact_name: {
        Args: {
          _contact: Omit<
            Database["public"]["Tables"]["contacts"]["Row"],
            Database["public"]["Tables"]["contacts"]["ComputedFields"]
          >
        }
        Returns: string
      }
      activity_daily: {
        Args: {
          _actors?: string[]
          _from: string
          _space: string
          _tz: string
          _until: string
        }
        Returns: {
          actor_id: string
          calls: number
          day: string
          deals: number
          meetings: number
          tasks: number
          total: number
        }[]
      }
      activity_feed: {
        Args: {
          _actors?: string[]
          _before?: string
          _from: string
          _kinds?: string[]
          _limit?: number
          _space: string
          _until: string
        }
        Returns: {
          actor_id: string
          created_at: string
          id: string
          object_id: string
          object_kind: string
          summary: Json
          verb: string
          via: string
        }[]
      }
      activity_masked: {
        Args: { _kind: string; _space: string; _summary: Json }
        Returns: Json
      }
      activity_masked_scope: {
        Args: { _kind: string; _object: string; _space: string; _summary: Json }
        Returns: Json
      }
      activity_mcp_grant: { Args: Record<PropertyKey, never>; Returns: string }
      activity_title: { Args: { _text: string }; Returns: string }
      activity_via: { Args: Record<PropertyKey, never>; Returns: string }
      activity_visible_actors: { Args: { _space: string }; Returns: string[] }
      add_interested_contact_table: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      add_on_keys: { Args: Record<PropertyKey, never>; Returns: string[] }
      admin_ai_efficiency: {
        Args: {
          _from: string
          _include_internal?: boolean
          _to: string
          _tz?: string
        }
        Returns: {
          active_users: number
          ai_users: number
          batch_cost_usd: number
          cache_read_tokens: number
          cache_write_tokens: number
          calls: number
          chat_answers: number
          chat_cost_usd: number
          cost_usd: number
          day: string
          input_tokens: number
        }[]
      }
      admin_ai_model_usage: {
        Args: { _since: string }
        Returns: {
          cache_read_tokens: number
          cache_write_tokens: number
          calls: number
          cost_usd: number
          input_tokens: number
          long_prompt: boolean
          model: string
          output_tokens: number
          purpose: string
          routed_from: string
        }[]
      }
      admin_ai_model_usage_by_tier: {
        Args: { _since: string }
        Returns: {
          batch: boolean
          cache_read_tokens: number
          cache_write_tokens: number
          calls: number
          cost_usd: number
          input_tokens: number
          long_prompt: boolean
          model: string
          output_tokens: number
          purpose: string
          routed_from: string
        }[]
      }
      admin_ai_quality_signals: {
        Args: { _since: string }
        Returns: {
          actions: number
          actions_undone: number
          asks: number
          calls: number
          failures: number
          purpose: string
          ratings_down: number
          ratings_up: number
          repeats: number
        }[]
      }
      admin_ai_top_calls: {
        Args: {
          _from: string
          _include_internal?: boolean
          _limit?: number
          _to: string
          _tz?: string
          _user_id?: string
        }
        Returns: {
          cache_read_tokens: number
          cache_write_tokens: number
          conversation_id: string
          cost_usd: number
          created_at: string
          has_files: boolean
          id: string
          input_tokens: number
          message_id: string
          model: string
          output_tokens: number
          purpose: string
          user_id: string
        }[]
      }
      admin_applied_migrations: {
        Args: { _names: string[] }
        Returns: {
          applied: boolean
          name: string
        }[]
      }
      admin_bug_report_list: {
        Args: {
          _code?: string
          _id?: string
          _include_internal?: boolean
          _kind?: string
          _limit?: number
          _source?: string
          _status?: string
        }
        Returns: {
          app_version: string
          browser: string
          console_errors: Json
          created_at: string
          description: string
          device: string
          error_code: string
          error_digest: string
          error_message: string
          expected: string
          id: string
          kind: string
          locale: string
          page: string
          screenshot_path: string
          source: string
          status: string
          updated_at: string
          user_id: string
          viewport: string
        }[]
      }
      admin_bug_report_set_status: {
        Args: { _id: string; _status: string }
        Returns: string
      }
      admin_bug_reports: {
        Args: { _code?: string; _include_internal?: boolean; _limit?: number }
        Returns: {
          app_version: string
          browser: string
          created_at: string
          description: string
          device: string
          error_code: string
          error_digest: string
          error_message: string
          id: string
          kind: string
          locale: string
          page: string
          source: string
          status: string
          user_id: string
          viewport: string
        }[]
      }
      admin_chat_message_costs: {
        Args: {
          _from: string
          _include_internal?: boolean
          _to: string
          _tz?: string
          _user_id?: string
        }
        Returns: {
          avg_usd: number
          avg_with_files_usd: number
          cache_read_tokens: number
          cache_write_tokens: number
          input_tokens: number
          max_at: string
          max_message_id: string
          max_usd: number
          max_user_id: string
          messages: number
          with_files: number
        }[]
      }
      admin_deployment_new_errors: {
        Args: { _versions: string[] }
        Returns: {
          groups: number
          version: string
        }[]
      }
      admin_digest_facts: { Args: { _day: string }; Returns: Json }
      admin_email_taken: { Args: { _email: string }; Returns: boolean }
      admin_email_usage: { Args: { _tz?: string }; Returns: Json }
      admin_error_badge: { Args: { _days?: number }; Returns: number }
      admin_error_group_people: {
        Args: { _fingerprint: string; _include_dev?: boolean }
        Returns: {
          country: string
          device: string
          last_at: string
          occurrences: number
          origin: string
          user_id: string
        }[]
      }
      admin_error_group_reports: {
        Args: { _fingerprint: string }
        Returns: {
          created_at: string
          error_code: string
          id: string
          kind: string
          source: string
          status: string
          user_id: string
        }[]
      }
      admin_error_groups: {
        Args: {
          _code?: string
          _first_version?: string
          _from: string
          _include_dev?: boolean
          _limit?: number
          _offset?: number
          _origin?: string
          _status?: string
          _to: string
          _version?: string
        }
        Returns: {
          action: string
          fingerprint: string
          first_at: string
          first_version: string
          last_at: string
          last_code: string
          last_version: string
          message: string
          occurrences: number
          origins: string[]
          page: string
          returned_at: string
          source: string
          status: string
          top_user: string
          total: number
          users: number
        }[]
      }
      admin_error_overview: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      admin_feature_requests: {
        Args: {
          _include_internal?: boolean
          _limit?: number
          _segment?: Json
          _status?: Database["public"]["Enums"]["feature_request_status"]
          _tz?: string
        }
        Returns: {
          created_at: string
          description: string
          id: string
          status: Database["public"]["Enums"]["feature_request_status"]
          title: string
          user_id: string
        }[]
      }
      admin_guide_faq_delete: {
        Args: { _id: string; _ip_hash?: string }
        Returns: undefined
      }
      admin_guide_faq_list: {
        Args: {
          _from: string
          _include_internal?: boolean
          _limit?: number
          _offset?: number
          _section?: string
          _to: string
        }
        Returns: {
          answer: Json
          asked: number
          asked_period: number
          cached_period: number
          edited_answer: Json
          edited_at: string
          edited_question: string
          helpful: number
          id: string
          internal_only: boolean
          last_asked_at: string
          locale: string
          published: boolean
          question: string
          section: string
          total: number
          unhelpful: number
        }[]
      }
      admin_guide_faq_save: {
        Args: {
          _answer: Json
          _id: string
          _ip_hash?: string
          _published: boolean
          _question: string
        }
        Returns: undefined
      }
      admin_guide_top_questions: {
        Args: { _limit?: number; _since: string; _until: string }
        Returns: {
          asked: number
          last_at: string
          question: string
          section: string
          unanswered: number
        }[]
      }
      admin_invite_accept: {
        Args: { _ip_hash?: string; _token_hash: string }
        Returns: undefined
      }
      admin_invite_claim: { Args: { _token_hash: string }; Returns: undefined }
      admin_invite_create: {
        Args: {
          _email?: string
          _ip_hash?: string
          _level?: string
          _note?: string
          _token_hash: string
        }
        Returns: string
      }
      admin_invite_revoke: {
        Args: { _id: string; _ip_hash?: string }
        Returns: undefined
      }
      admin_members: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          added_at: string
          last_login_at: string
          last_seen_at: string
          level: string
          logins_30d: number
          removed_at: string
          role: string
          user_id: string
        }[]
      }
      admin_nps_comments: {
        Args: {
          _from: string
          _include_internal?: boolean
          _limit?: number
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          comment: string
          created_at: string
          score: number
          user_id: string
        }[]
      }
      admin_partner_payout_set_status: {
        Args: { _id: string; _ip_hash?: string; _status: string }
        Returns: Json
      }
      admin_people: {
        Args: { _ids: string[] }
        Returns: {
          display_name: string
          email: string
          user_id: string
        }[]
      }
      admin_plan_catalog_discard_draft: {
        Args: { _ip_hash?: string }
        Returns: boolean
      }
      admin_plan_catalog_publish: {
        Args: { _expected: string; _ip_hash?: string; _payload: Json }
        Returns: string
      }
      admin_plan_catalog_publish_full: {
        Args: {
          _add_ons: Json
          _expected: string
          _ip_hash?: string
          _payload: Json
        }
        Returns: string
      }
      admin_plan_catalog_restore: {
        Args: { _expected: string; _ip_hash?: string; _version: string }
        Returns: string
      }
      admin_plan_catalog_save_draft: {
        Args: { _ip_hash?: string; _payload: Json }
        Returns: string
      }
      admin_plan_catalog_save_draft_full: {
        Args: { _add_ons: Json; _ip_hash?: string; _payload: Json }
        Returns: string
      }
      admin_plan_user_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          accounts: number
          cancelling: number
          expired: number
          plan_key: string
          trialing: number
        }[]
      }
      admin_promo_code_save: {
        Args: {
          _active: boolean
          _benefit: string
          _benefit_value: number
          _code: string
          _commission_percent: number
          _id: string
          _ip_hash?: string
          _kind: string
          _max_uses: number
          _partner_email: string
          _partner_name: string
          _partner_note: string
          _valid_from: string
          _valid_to: string
        }
        Returns: string
      }
      admin_promo_code_set_active: {
        Args: { _active: boolean; _id: string; _ip_hash?: string }
        Returns: undefined
      }
      admin_promo_code_stats: {
        Args: { _since: string }
        Returns: {
          code_id: string
          paying: number
          paying_since: number
          payouts_due: Json
          payouts_paid: Json
          redemptions: number
          redemptions_since: number
        }[]
      }
      admin_promo_code_users: {
        Args: { _code_id: string; _limit: number; _offset: number }
        Returns: {
          first_paid_at: string
          is_internal: boolean
          redeemed_at: string
          source: string
          total: number
          user_id: string
        }[]
      }
      admin_remove: {
        Args: { _ip_hash?: string; _user_id: string }
        Returns: undefined
      }
      admin_require_owner: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      admin_require_sole_owner: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      admin_satisfaction_responses: {
        Args: {
          _from: string
          _include_internal?: boolean
          _limit?: number
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          created_at: string
          improve: string
          liked: string
          satisfaction: number
          user_id: string
        }[]
      }
      admin_session_end: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      admin_session_touch: { Args: { _activity?: boolean }; Returns: Json }
      admin_set_ai_user_cap: {
        Args: {
          _blocked: boolean
          _cap_usd: number
          _ip_hash?: string
          _user_id: string
        }
        Returns: Json
      }
      admin_set_app_setting: {
        Args: { _ip_hash?: string; _key: string; _value: Json }
        Returns: Json
      }
      admin_set_level: {
        Args: { _ip_hash?: string; _level: string; _user_id: string }
        Returns: undefined
      }
      admin_set_trusted_devices: {
        Args: { _enabled: boolean; _ip_hash?: string }
        Returns: boolean
      }
      admin_subscription_set: {
        Args: {
          _billing: string
          _cancel_at_period_end: boolean
          _ip_hash?: string
          _period_end: string
          _plan_key: string
          _status: string
          _user_id: string
        }
        Returns: Json
      }
      admin_tracked_link_create: {
        Args: {
          _campaign: string
          _channel: string
          _content: string
          _ip_hash?: string
          _target: string
        }
        Returns: Json
      }
      admin_trusted_device_add: {
        Args: {
          _ip_hash?: string
          _label?: string
          _token_hash: string
          _user_id: string
        }
        Returns: string
      }
      admin_trusted_device_revoke: {
        Args: { _id: string; _ip_hash?: string }
        Returns: boolean
      }
      admin_trusted_devices_enabled: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      admin_trusted_session_open: {
        Args: {
          _device_id: string
          _session_id: string
          _token_hash: string
          _user_id: string
        }
        Returns: boolean
      }
      admin_user_sign_out: { Args: { _user_id: string }; Returns: number }
      admin_users_at_risk: {
        Args: { _days?: number; _include_internal?: boolean; _limit?: number }
        Returns: {
          billing: string
          last_active_at: string
          plan_key: string
          total: number
          user_id: string
        }[]
      }
      analytics_take_quota: {
        Args: { _limit: number; _units: number; _user_id: string }
        Returns: number
      }
      app_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          expired: number
          trialing: number
          waitlist: number
          waitlist_confirmed: number
        }[]
      }
      award_xp: { Args: { _reason: string; _ref_id?: string }; Returns: Json }
      billing_alert_add: {
        Args: {
          _amount?: number
          _billing?: string
          _currency?: string
          _kind: string
          _mode: string
          _plan_key?: string
          _ref: string
          _user_id: string
        }
        Returns: boolean
      }
      billing_alerts_claim: {
        Args: { _tz?: string }
        Returns: {
          amount: number
          billing: string
          created_at: string
          currency: string
          id: string
          kind: string
          plan_key: string
          stripe_mode: string
          user_id: string
        }[]
      }
      billing_alerts_release: { Args: { _ids: string[] }; Returns: undefined }
      billing_apply_subscription: {
        Args: {
          _amount?: number
          _billing: string
          _cancel_at_period_end: boolean
          _currency?: string
          _event_at: string
          _mode: string
          _period_end: string
          _period_start: string
          _plan_key: string
          _scheduled_at?: string
          _scheduled_billing?: string
          _scheduled_plan_key?: string
          _status: string
          _subscription_ref: string
          _trial_end: string
          _user_id: string
        }
        Returns: Json
      }
      billing_customer_save: {
        Args: { _customer_id: string; _mode: string; _user_id: string }
        Returns: string
      }
      billing_event_claim: {
        Args: {
          _created: string
          _event_id: string
          _mode: string
          _type: string
        }
        Returns: string
      }
      billing_event_finish: {
        Args: {
          _detail?: Json
          _event_id: string
          _outcome: string
          _user_id?: string
        }
        Returns: undefined
      }
      billing_mode_allowed: {
        Args: { _mode: string; _user_id: string }
        Returns: boolean
      }
      billing_record_payment: {
        Args: {
          _amount: number
          _billing?: string
          _currency: string
          _event_at: string
          _invoice_ref: string
          _invoice_url?: string
          _mode: string
          _paid_at: string
          _period_end?: string
          _period_start?: string
          _plan_key?: string
          _status: string
          _user_id: string
          _vat_amount: number
        }
        Returns: Json
      }
      book_invoice_income: {
        Args: {
          _invoice: Omit<
            Database["public"]["Tables"]["invoices"]["Row"],
            Database["public"]["Tables"]["invoices"]["ComputedFields"]
          >
          _paid_on: string
        }
        Returns: undefined
      }
      booking_notification_labels: {
        Args: { _ids: string[] }
        Returns: {
          actor_name: string
          guest_name: string
          id: string
          starts_at: string
        }[]
      }
      bug_report_create: {
        Args: {
          _app_version?: string
          _browser?: string
          _console_errors?: Json
          _description: string
          _device?: string
          _expected?: string
          _kind: string
          _limit_user?: number
          _locale?: string
          _page: string
          _user_id: string
          _viewport?: string
        }
        Returns: string
      }
      bug_report_submit: {
        Args: {
          _app_version?: string
          _browser?: string
          _description?: string
          _device?: string
          _error_code?: string
          _error_digest?: string
          _error_message?: string
          _ip_hash: string
          _limit_anonymous?: number
          _limit_user?: number
          _locale?: string
          _page: string
          _source: string
          _user_id: string
          _viewport?: string
        }
        Returns: string
      }
      bug_report_support: {
        Args: {
          _app_version?: string
          _browser?: string
          _contact_email?: string
          _description: string
          _device?: string
          _expected?: string
          _ip_hash: string
          _kind: string
          _limit_anonymous?: number
          _limit_user?: number
          _locale?: string
          _page: string
          _user_id: string
          _viewport?: string
        }
        Returns: string
      }
      bug_report_upload_slot: {
        Args: {
          _ip_hash: string
          _limit?: number
          _mime: string
          _name: string
          _path: string
          _size: number
          _user_id: string
        }
        Returns: string
      }
      calendar_event_from_private_calendar: {
        Args: { _event: string }
        Returns: boolean
      }
      calendar_event_is_private: {
        Args: { _event: string; _private: boolean; _source: string }
        Returns: boolean
      }
      calendar_event_people: {
        Args: { _event: string }
        Returns: {
          avatar_url: string
          name: string
          status: string
          user_id: string
        }[]
      }
      calendar_groups: {
        Args: { _space: string }
        Returns: {
          color: string
          id: string
          name: string
          people: string[]
        }[]
      }
      calendar_invite_respond: {
        Args: { _accept: boolean; _event: string }
        Returns: boolean
      }
      calendar_level_rank: { Args: { _level: string }; Returns: number }
      calendar_meeting_create: {
        Args: {
          _attendees: string[]
          _description?: string
          _ends: string
          _space: string
          _starts: string
          _title: string
        }
        Returns: string
      }
      calendar_my_shares: {
        Args: { _space: string }
        Returns: {
          avatar_url: string
          calendars: string[]
          entry: string
          group_id: string
          level: string
          member_count: number
          name: string
          share_id: string
          target_kind: string
          target_user_id: string
          updated_at: string
        }[]
      }
      calendar_my_sources: {
        Args: Record<PropertyKey, never>
        Returns: {
          key: string
          name: string
          private_default: boolean
          writes: boolean
        }[]
      }
      calendar_notification_labels: {
        Args: { _ids: string[] }
        Returns: {
          actor_name: string
          event_starts_at: string
          event_title: string
          id: string
          level: string
          request_status: string
        }[]
      }
      calendar_people_busy: {
        Args: { _from: string; _people: string[]; _space: string; _to: string }
        Returns: {
          all_day: boolean
          ends_at: string
          known: boolean
          person_id: string
          starts_at: string
        }[]
      }
      calendar_person_sources: {
        Args: { _person: string }
        Returns: {
          key: string
          name: string
          writes: boolean
        }[]
      }
      calendar_request_retry_days: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      calendar_requests_waiting: {
        Args: { _user: string }
        Returns: {
          id: string
          level: string
          name: string
          space_id: string
        }[]
      }
      calendar_set_private_default: {
        Args: { _calendar: string; _private: boolean }
        Returns: boolean
      }
      calendar_share_levels_of: {
        Args: { _owner: string; _space: string; _viewer: string }
        Returns: {
          level: string
          source: string
        }[]
      }
      calendar_share_remove: { Args: { _share: string }; Returns: boolean }
      calendar_share_request_create: {
        Args: { _level: string; _message?: string; _space: string; _to: string }
        Returns: string
      }
      calendar_share_request_respond: {
        Args: { _approve: boolean; _level?: string; _request: string }
        Returns: string
      }
      calendar_share_requests_list: {
        Args: { _space: string }
        Returns: {
          approved_level: string
          avatar_url: string
          created_at: string
          id: string
          incoming: boolean
          level: string
          message: string
          name: string
          person_id: string
          responded_at: string
          retry_at: string
          space_id: string
          status: string
        }[]
      }
      calendar_share_set: {
        Args: {
          _calendars: string[]
          _level: string
          _space: string
          _target: string
          _target_kind: string
        }
        Returns: string
      }
      calendar_share_sources_ok: {
        Args: { _sources: string[] }
        Returns: boolean
      }
      calendar_share_upsert: {
        Args: {
          _calendars: string[]
          _level: string
          _notify: boolean
          _owner: string
          _space: string
          _target: string
          _target_kind: string
        }
        Returns: string
      }
      calendar_shared_event_delete: {
        Args: { _event: string }
        Returns: boolean
      }
      calendar_shared_event_save: {
        Args: {
          _all_day: boolean
          _description?: string
          _ends: string
          _event: string
          _kind: string
          _owner: string
          _private?: boolean
          _space: string
          _starts: string
          _title: string
        }
        Returns: string
      }
      calendar_shared_events: {
        Args: { _from: string; _space: string; _to: string }
        Returns: {
          all_day: boolean
          busy_only: boolean
          calendar_key: string
          can_edit: boolean
          created_by: string
          created_by_name: string
          description: string
          ends_at: string
          id: string
          invite_status: string
          kind: string
          level: string
          location: string
          person_id: string
          private: boolean
          source: string
          starts_at: string
          title: string
        }[]
      }
      calendar_sync_allowed: { Args: { _user: string }; Returns: boolean }
      calendar_sync_apply: {
        Args: {
          _calendar: string
          _delete_series?: string[]
          _deletes?: string[]
          _rows?: Json
        }
        Returns: Json
      }
      calendar_sync_forget: {
        Args: {
          _calendar?: string
          _connection: string
          _keep_written?: boolean
        }
        Returns: number
      }
      calendar_sync_outbox_claim: {
        Args: { _limit?: number; _user: string }
        Returns: {
          attempts: number
          claimed_until: string | null
          created_at: string
          event_id: string
          id: number
          last_error: string | null
          link: Json | null
          op: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "calendar_sync_outbox"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      calendar_visible_people: {
        Args: { _space: string }
        Returns: {
          avatar_url: string
          can_write: boolean
          is_owner: boolean
          level: string
          name: string
          sources: Json
          user_id: string
          writes_to: string
        }[]
      }
      cancel_invoice: {
        Args: { _invoice_id: string }
        Returns: {
          accent_color: string | null
          amount: number
          cancelled_at: string | null
          contact_id: string | null
          created_at: string
          credited_invoice_id: string | null
          currency: string
          customer: NonNullable<Json>
          customer_name: string | null
          deal_id: string | null
          due_on: string | null
          fakturoid_id: number | null
          id: string
          issued_on: string | null
          items: NonNullable<Json>
          kind: string
          locale: string
          note: string | null
          number: string | null
          paid_on: string | null
          pdf_path: string | null
          qr_enabled: boolean
          rounding: number
          sent_at: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          style: string | null
          subtotal: number
          supplier: Json | null
          taxable_on: string | null
          total: number
          updated_at: string
          user_id: string
          variable_symbol: string | null
          vat_mode: string
          vat_total: number
        }
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      chat_attachment_opened: { Args: { _path: string }; Returns: undefined }
      chat_attachment_readable: { Args: { _name: string }; Returns: boolean }
      chat_attachment_uploadable: { Args: { _name: string }; Returns: boolean }
      chat_attachments_due: {
        Args: { _limit?: number }
        Returns: {
          action: string
          path: string
        }[]
      }
      chat_attachments_mark: {
        Args: { _action: string; _paths: string[] }
        Returns: number
      }
      chat_attachments_valid: {
        Args: { _items: Json; _message: string; _owner: string }
        Returns: boolean
      }
      chat_direct_peer_gone: { Args: { _channel: string }; Returns: boolean }
      chat_email_claim: {
        Args: { _idle_minutes?: number; _user: string }
        Returns: boolean
      }
      chat_email_digest: {
        Args: { _user: string }
        Returns: {
          channel_id: string
          kind: string
          mentions: number
          messages: number
          name: string
          owner_id: string
          peer: string
        }[]
      }
      chat_is_member: { Args: { _channel: string }; Returns: boolean }
      chat_mark_read: {
        Args: { _channel: string; _until?: string }
        Returns: string
      }
      chat_member_names: {
        Args: { _members: string[]; _owner: string }
        Returns: {
          member: string
          name: string
        }[]
      }
      chat_member_token: { Args: { _owner: string }; Returns: string }
      chat_open_direct: { Args: { _to: string }; Returns: string }
      chat_orphan_uploads: {
        Args: { _limit?: number }
        Returns: {
          path: string
        }[]
      }
      chat_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          archived: boolean
          color: string
          created_at: string
          group_id: string
          id: string
          kind: string
          last_at: string
          last_attachments: number
          last_body: string
          last_deleted: boolean
          last_id: string
          last_read_at: string
          last_sender: string
          member_count: number
          mentioned: boolean
          muted: boolean
          muted_all: boolean
          name: string
          peer: string
          pinned_at: string
          unread: number
        }[]
      }
      chat_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          has_account: boolean
          is_owner: boolean
          job_title: string
          member: string
          name: string
          status: Database["public"]["Enums"]["worker_status"]
        }[]
      }
      chat_set_member_flags: {
        Args: { _channel: string; _muted?: boolean; _pinned?: boolean }
        Returns: undefined
      }
      chat_set_muted_all: {
        Args: { _channel: string; _muted: boolean }
        Returns: undefined
      }
      chat_trashed_files: {
        Args: { _paths: string[] }
        Returns: {
          path: string
        }[]
      }
      chat_typing_topic_allowed: {
        Args: { _send: boolean; _topic: string }
        Returns: boolean
      }
      choose_path: { Args: { _path_key: string }; Returns: Json }
      company_can_edit_worker: {
        Args: { _worker_id: string }
        Returns: boolean
      }
      company_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          color: string
          description: string
          id: string
          member_count: number
          name: string
          position: number
        }[]
      }
      company_mcp_clients: {
        Args: Record<PropertyKey, never>
        Returns: {
          clients: number
          last_used_at: string
          worker_id: string
        }[]
      }
      company_remove_worker: {
        Args: { _assignee?: string; _worker_id: string }
        Returns: {
          crm_tasks: number
          deals: number
          worker_tasks: number
        }[]
      }
      company_set_group_member: {
        Args: { _group_id: string; _member: boolean; _worker_id: string }
        Returns: undefined
      }
      company_tree: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          display_name: string
          group_ids: string[]
          id: string
          job_title: string
          manager_id: string
          name: string
          open_deals: number
          open_tasks: number
          status: Database["public"]["Enums"]["worker_status"]
          user_id: string
        }[]
      }
      company_update_worker: {
        Args: { _patch: Json; _worker_id: string }
        Returns: undefined
      }
      company_visible_worker_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      company_visible_worker_ids_in: {
        Args: { _space: string }
        Returns: string[]
      }
      company_worker: {
        Args: { _worker_id: string }
        Returns: {
          avatar_url: string
          can_edit: boolean
          created_at: string
          description: string
          email: string
          first_name: string
          id: string
          is_self: boolean
          job_title: string
          last_name: string
          manager_id: string
          name: string
          phone: string
          status: Database["public"]["Enums"]["worker_status"]
          user_id: string
        }[]
      }
      company_worker_impact: {
        Args: { _worker_id: string }
        Returns: {
          open_crm_tasks: number
          open_deals: number
          open_worker_tasks: number
        }[]
      }
      contact_city_counts: {
        Args: { _space: string; _table?: string }
        Returns: {
          city: string
          contacts: number
        }[]
      }
      contact_email_host: { Args: { _website: string }; Returns: string }
      contact_email_lookup_progress: {
        Args: { _space: string }
        Returns: {
          done: number
          found: number
          total: number
        }[]
      }
      contact_email_lookups_claim: {
        Args: { _limit?: number; _space?: string }
        Returns: {
          attempts: number
          batch_id: string
          contact_id: string
          created_at: string
          finished_at: string | null
          found: number
          host: string
          id: string
          origin: string
          reason: string | null
          requested_by: string | null
          started_at: string | null
          status: string
          user_id: string
          website: string
        }[]
        SetofOptions: {
          from: "*"
          to: "contact_email_lookups"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      contact_email_lookups_enqueue: {
        Args: { _contact_ids: string[]; _origin: string; _space: string }
        Returns: {
          batch_id: string
          limited: number
          queued: number
          skipped: number
        }[]
      }
      contact_email_lookups_limit_of: {
        Args: { _space: string }
        Returns: number
      }
      contact_history: {
        Args: { _contact: string }
        Returns: {
          actor_id: string | null
          attachments: NonNullable<Json>
          contact_id: string | null
          content: string | null
          created_at: string
          created_via: string
          created_via_client: string | null
          deal_id: string | null
          edited_at: string | null
          id: string
          occurred_at: string
          type: Database["public"]["Enums"]["contact_activity_type"]
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "contact_activities"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      contact_in_scope: {
        Args: { _contact: string; _created_by: string; _tables: string[] }
        Returns: boolean
      }
      contact_is_mine: {
        Args: { _contact: string; _owner?: string }
        Returns: boolean
      }
      contact_owner_name: {
        Args: { _owner: string; _space: string }
        Returns: string
      }
      contact_person_ok: {
        Args: { _person: string; _space: string }
        Returns: boolean
      }
      contact_refill: { Args: { _worker: string }; Returns: number }
      contact_tables_add_interested: {
        Args: { _cs: boolean; _ws: string }
        Returns: string
      }
      contact_tables_untouched: { Args: { _ws: string }; Returns: boolean }
      contact_trashed: { Args: { _id: string }; Returns: boolean }
      contact_unclaimed: {
        Args: { _contact: string; _owner: string; _space: string }
        Returns: boolean
      }
      contacts_assign: {
        Args: { _contacts: string[]; _people: string[]; _space: string }
        Returns: number
      }
      contacts_assign_next: {
        Args: {
          _count: number
          _person: string
          _space: string
          _table: string
        }
        Returns: number
      }
      contacts_assigned_notify: {
        Args: {
          _actor: string
          _count: number
          _person: string
          _space: string
        }
        Returns: undefined
      }
      contacts_filter_ids: {
        Args: {
          _city: string
          _limit: number
          _space: string
          _table: string
          _tag: string
          _unclaimed: boolean
        }
        Returns: string[]
      }
      contacts_import: {
        Args: {
          _assignees?: string[]
          _owner?: string
          _rows: Json
          _space: string
          _table?: string
        }
        Returns: Json
      }
      contacts_pick: {
        Args: {
          _city?: string
          _limit?: number
          _space: string
          _table?: string
          _tag?: string
          _unclaimed?: boolean
        }
        Returns: string[]
      }
      contacts_set_owner: {
        Args: { _contacts: string[]; _owner: string; _space: string }
        Returns: number
      }
      contacts_unassign: {
        Args: { _contacts: string[]; _people?: string[]; _space: string }
        Returns: number
      }
      count_generation_keyword: {
        Args: { _keyword: string }
        Returns: undefined
      }
      create_invoice_from_deal: {
        Args: { _deal_id: string }
        Returns: {
          accent_color: string | null
          amount: number
          cancelled_at: string | null
          contact_id: string | null
          created_at: string
          credited_invoice_id: string | null
          currency: string
          customer: NonNullable<Json>
          customer_name: string | null
          deal_id: string | null
          due_on: string | null
          fakturoid_id: number | null
          id: string
          issued_on: string | null
          items: NonNullable<Json>
          kind: string
          locale: string
          note: string | null
          number: string | null
          paid_on: string | null
          pdf_path: string | null
          qr_enabled: boolean
          rounding: number
          sent_at: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          style: string | null
          subtotal: number
          supplier: Json | null
          taxable_on: string | null
          total: number
          updated_at: string
          user_id: string
          variable_symbol: string | null
          vat_mode: string
          vat_total: number
        }
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      crm_task_assignees: {
        Args: Record<PropertyKey, never>
        Returns: {
          is_owner: boolean
          name: string
          user_id: string
        }[]
      }
      crm_task_editable: {
        Args: { _contact: string; _deal: string; _owner: string }
        Returns: boolean
      }
      crm_task_target_visible: {
        Args: { _contact: string; _deal: string; _owner: string }
        Returns: boolean
      }
      currency_digits: { Args: { _code: string }; Returns: number }
      current_plan: {
        Args: { _user_id: string }
        Returns: {
          ai_calls_limit: number
          daily_generation_limit: number
          file_uploads_limit: number
          monthly_generation_limit: number
          plan_key: string
          read_only: boolean
          status: string
          trial_ends_at: string
        }[]
      }
      current_workspace_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      custom_theme_by_code: {
        Args: { _code: string }
        Returns: {
          author: string
          name: string
          tokens: Json
        }[]
      }
      custom_theme_readable: { Args: { _t: Json }; Returns: boolean }
      custom_themes_allowed: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      dashboard_context: { Args: { _space: string }; Returns: Json }
      dashboard_items_valid: { Args: { _items: Json }; Returns: boolean }
      deal_contacts_mine: {
        Args: { _assignee: string; _deal: string }
        Returns: boolean
      }
      deal_entry_attachments_valid: { Args: { _value: Json }; Returns: boolean }
      deal_entry_file_deal: { Args: { _path: string }; Returns: string }
      deal_entry_mentions: { Args: { _text: string }; Returns: string[] }
      deal_entry_orphan_files: {
        Args: { _limit?: number }
        Returns: {
          path: string
        }[]
      }
      deal_entry_visible: { Args: { _deal: string }; Returns: boolean }
      deal_entry_writable: { Args: { _deal: string }; Returns: boolean }
      deal_notification_labels: {
        Args: { _ids: string[] }
        Returns: {
          actor_name: string
          deal_title: string
          id: string
        }[]
      }
      deal_set_assignees: {
        Args: { _assignees: string[]; _deal: string }
        Returns: string[]
      }
      deal_tasks_last_done: {
        Args: { _workspace: string }
        Returns: {
          deal_id: string
          last_done_at: string
        }[]
      }
      deal_trashed: { Args: { _id: string }; Returns: boolean }
      default_space_id: { Args: Record<PropertyKey, never>; Returns: string }
      deployment_record: {
        Args: {
          _base_sha?: string
          _branch?: string
          _built_at?: string
          _commits?: Json
          _environment: string
          _files_changed?: number
          _migrations?: string[]
          _repo_url?: string
          _sha: string
          _truncated?: boolean
          _version: string
        }
        Returns: boolean
      }
      error_alert_claim: {
        Args: {
          _event_id: string
          _fingerprint_minutes?: number
          _hourly_limit?: number
        }
        Returns: {
          day_count: number
          decision: string
          recipients: Json
          send_id: string
          since_last: number
        }[]
      }
      error_alert_critical: { Args: { _event_id: string }; Returns: boolean }
      error_alert_critical_place: {
        Args: { _action: string; _page: string }
        Returns: boolean
      }
      error_alert_digest_claim: {
        Args: { _max_groups?: number }
        Returns: {
          groups: Json
          recipients: Json
          send_id: string
          since: string
          total: number
        }[]
      }
      error_alerts_audit: { Args: { _value: Json }; Returns: Json }
      error_event_record: {
        Args: {
          _action?: string
          _app_version?: string
          _browser?: string
          _code: string
          _country?: string
          _device?: string
          _digest?: string
          _environment?: string
          _fingerprint: string
          _ip_hash?: string
          _limit_anonymous?: number
          _limit_user?: number
          _locale?: string
          _message: string
          _origin_hint?: string
          _page: string
          _source: string
          _stack?: string
          _transport?: string
          _user_id?: string
          _viewport?: string
        }
        Returns: {
          event_id: string
          outcome: string
        }[]
      }
      error_origin_of: {
        Args: {
          _environment: string
          _hint?: string
          _transport?: string
          _user_id: string
        }
        Returns: string
      }
      evaluate_achievements: { Args: Record<PropertyKey, never>; Returns: Json }
      fakturoid_apply_invoice: {
        Args: {
          _amount: number
          _due_on: string
          _fakturoid_id: number
          _move_deal: boolean
          _number: string
          _paid_on: string
          _status: Database["public"]["Enums"]["invoice_status"]
          _user_id: string
        }
        Returns: Json
      }
      feedback_rules: { Args: Record<PropertyKey, never>; Returns: Json }
      feedback_status: { Args: Record<PropertyKey, never>; Returns: Json }
      finance_daily_totals: {
        Args: { _from: string; _to: string }
        Returns: {
          day: string
          expense: number
          income: number
        }[]
      }
      finance_month_weeks: { Args: { _month: string }; Returns: number }
      finance_monthly_totals: {
        Args: { _from: string; _to: string }
        Returns: {
          expense: number
          income: number
          month: string
        }[]
      }
      finance_plan_month_closed: {
        Args: { _month: string; _space: string }
        Returns: boolean
      }
      finance_plan_transactions: {
        Args: { _from: string; _space: string; _to: string }
        Returns: {
          amount: number
          category: string
          contact_id: string
          currency: string
          deal_id: string
          description: string
          id: string
          invoice_id: string
          occurred_on: string
          recurring_payment_id: string
          type: Database["public"]["Enums"]["transaction_type"]
        }[]
      }
      finance_plan_write_month: {
        Args: {
          _currency: string
          _month: string
          _opening: number
          _replace?: boolean
          _reserve: number
          _rows: Json
          _space: string
        }
        Returns: string
      }
      finance_totals: {
        Args: { _category?: string; _from: string; _to: string }
        Returns: {
          expense: number
          income: number
        }[]
      }
      finance_totals_by_currency: {
        Args: { _category?: string; _from: string; _to: string }
        Returns: {
          currency: string
          expense: number
          income: number
        }[]
      }
      game_daily_cap: { Args: { _kind: string }; Returns: number }
      game_evaluate_achievements: {
        Args: { _tz: string; _uid: string }
        Returns: Json
      }
      game_grant: {
        Args: {
          _cap_group?: string
          _day_start: string
          _key: string
          _kind: string
          _uid: string
          _xp: number
        }
        Returns: number
      }
      game_level_for_xp: { Args: { _xp: number }; Returns: number }
      game_level_threshold: { Args: { _level: number }; Returns: number }
      game_metrics: { Args: { _tz: string; _uid: string }; Returns: Json }
      game_state: { Args: Record<PropertyKey, never>; Returns: Json }
      game_streak: {
        Args: { _tz: string; _uid: string }
        Returns: {
          freeze_available: boolean
          streak: number
        }[]
      }
      game_timezone: { Args: { _uid: string }; Returns: string }
      game_unlock_json: {
        Args: { _key: string; _level: number; _source: string }
        Returns: Json
      }
      global_search: {
        Args: {
          _amount?: number
          _kinds?: string[]
          _limit?: number
          _phone_patterns?: string[]
          _query: string
        }
        Returns: {
          data: Json
          id: string
          kind: string
          rank: number
          title: string
        }[]
      }
      grant_beta_plan: { Args: { _user_id: string }; Returns: undefined }
      grant_used_sections: { Args: { _uid: string }; Returns: undefined }
      grant_worker_plan: { Args: { _user_id: string }; Returns: undefined }
      grant_worker_rewards: {
        Args: {
          _basis: number
          _description: string
          _on_time: boolean
          _session_id: string
          _source_ref: string
          _task_id: string
          _trigger: Database["public"]["Enums"]["reward_trigger"]
          _worker_id: string
        }
        Returns: number
      }
      guide_faq_asked: {
        Args: { _cached: boolean; _id: string; _internal: boolean }
        Returns: undefined
      }
      guide_question_rate: {
        Args: { _rating: number; _token: string }
        Returns: boolean
      }
      has_permission: {
        Args: { _action: string; _owner: string; _section: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_section_access: {
        Args: { _level: string; _owner: string; _section: string }
        Returns: boolean
      }
      hex_contrast: { Args: { _a: string; _b: string }; Returns: number }
      hex_luminance: { Args: { _hex: string }; Returns: number }
      import_generated_contacts: {
        Args: {
          _country?: string
          _industry?: string
          _limit: number
          _places: Json
        }
        Returns: {
          created: number
          duplicates: number
        }[]
      }
      industry_insights: { Args: Record<PropertyKey, never>; Returns: Json }
      initialize_user: {
        Args: { _locale?: string; _user_id: string }
        Returns: undefined
      }
      invite_account_lookup: {
        Args: { _actor: string; _value: string }
        Returns: Json
      }
      invoice_items_valid: { Args: { _items: Json }; Returns: boolean }
      invoice_pdf_readable: { Args: { _name: string }; Returns: boolean }
      invoice_supplier_snapshot: {
        Args: {
          _profile: Omit<
            Database["public"]["Tables"]["invoice_profiles"]["Row"],
            Database["public"]["Tables"]["invoice_profiles"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      invoice_totals: {
        Args: { _currency: string; _items: Json; _vat_mode: string }
        Returns: Record<string, unknown>
      }
      is_client_request: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_deal_assignee: { Args: { _deal: string }; Returns: boolean }
      is_internal_account: { Args: { _user_id: string }; Returns: boolean }
      is_space_member: { Args: { _space: string }; Returns: boolean }
      is_space_owner: { Args: { _space: string }; Returns: boolean }
      is_workspace_member: {
        Args: { _owner: string; _user: string }
        Returns: boolean
      }
      issue_invoice: {
        Args: { _invoice_id: string }
        Returns: {
          accent_color: string | null
          amount: number
          cancelled_at: string | null
          contact_id: string | null
          created_at: string
          credited_invoice_id: string | null
          currency: string
          customer: NonNullable<Json>
          customer_name: string | null
          deal_id: string | null
          due_on: string | null
          fakturoid_id: number | null
          id: string
          issued_on: string | null
          items: NonNullable<Json>
          kind: string
          locale: string
          note: string | null
          number: string | null
          paid_on: string | null
          pdf_path: string | null
          qr_enabled: boolean
          rounding: number
          sent_at: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          style: string | null
          subtotal: number
          supplier: Json | null
          taxable_on: string | null
          total: number
          updated_at: string
          user_id: string
          variable_symbol: string | null
          vat_mode: string
          vat_total: number
        }
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      jarvis_briefing_candidates: {
        Args: { _limit: number; _now: string }
        Returns: {
          user_id: string
        }[]
      }
      jarvis_conversation_spend: {
        Args: { _conversation_id: string; _since: string; _user_id: string }
        Returns: number
      }
      jarvis_month_spend: {
        Args: { _since: string }
        Returns: {
          calls: number
          cost_usd: number
        }[]
      }
      jarvis_notes: {
        Args: { _body_chars?: number; _query?: string; _space?: string }
        Returns: {
          author: string
          body: string
          id: string
          kind: string
          links: Json
          match_rank: number
          pinned: boolean
          recent: boolean
          role: string
          title: string
          updated_at: string
        }[]
      }
      jarvis_range_spend: {
        Args: { _since: string; _until: string }
        Returns: {
          calls: number
          cost_usd: number
          top_user_cost_usd: number
        }[]
      }
      jarvis_space_calls: {
        Args: { _since: string; _space_id: string; _user_id: string }
        Returns: number
      }
      jarvis_space_month_spend: {
        Args: { _since: string; _space_id: string }
        Returns: number
      }
      jarvis_top_user_spend: {
        Args: { _since: string }
        Returns: {
          cost_usd: number
          user_id: string
        }[]
      }
      jarvis_user_month_spend: {
        Args: { _since: string; _user_id: string }
        Returns: number
      }
      jarvis_watch_candidates: {
        Args: { _active_since: string; _limit: number }
        Returns: {
          last_run_at: string
          user_id: string
        }[]
      }
      jwt_totp_at: { Args: { _claims: Json }; Returns: string }
      link_deal_to_booked_meeting: {
        Args: { _deal_id: string }
        Returns: string
      }
      mark_invoice_paid: {
        Args: { _invoice_id: string }
        Returns: {
          accent_color: string | null
          amount: number
          cancelled_at: string | null
          contact_id: string | null
          created_at: string
          credited_invoice_id: string | null
          currency: string
          customer: NonNullable<Json>
          customer_name: string | null
          deal_id: string | null
          due_on: string | null
          fakturoid_id: number | null
          id: string
          issued_on: string | null
          items: NonNullable<Json>
          kind: string
          locale: string
          note: string | null
          number: string | null
          paid_on: string | null
          pdf_path: string | null
          qr_enabled: boolean
          rounding: number
          sent_at: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          style: string | null
          subtotal: number
          supplier: Json | null
          taxable_on: string | null
          total: number
          updated_at: string
          user_id: string
          variable_symbol: string | null
          vat_mode: string
          vat_total: number
        }
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      marketing_link_stats: {
        Args: {
          _from: string
          _include_internal?: boolean
          _to: string
          _tz?: string
        }
        Returns: {
          accounts: number
          campaign: string
          channel: string
          clicks: number
          code: string
          content: string
          created_at: string
          id: string
          paying: number
          target_path: string
          waitlist: number
        }[]
      }
      marketing_stats: {
        Args: {
          _from: string
          _group: string
          _include_internal?: boolean
          _to: string
          _tz?: string
        }
        Returns: {
          accounts: number
          clicks: number
          confirmed: number
          key: string
          paying: number
          waitlist: number
          with_account: number
        }[]
      }
      marketing_waitlist_overview: {
        Args: { _include_internal?: boolean }
        Returns: {
          confirmed: number
          invitable: number
          invited: number
          total: number
          with_account: number
        }[]
      }
      mcp_rate_hit: { Args: { _grant: string }; Returns: number }
      mcp_space_open: { Args: { _space: string }; Returns: boolean }
      meetings_daily: {
        Args: { _actor?: string; _from: string; _timezone: string; _to: string }
        Returns: {
          day: string
          meetings: number
        }[]
      }
      member_spaces: { Args: Record<PropertyKey, never>; Returns: string[] }
      membership_status_of: {
        Args: { _status: Database["public"]["Enums"]["worker_status"] }
        Returns: string
      }
      metric_activation: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          activated: number
          eligible: number
          pct: number
          signups: number
        }[]
      }
      metric_active_days: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          days: number
          user_weeks: number
        }[]
      }
      metric_active_events: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      metric_admin_user_detail: {
        Args: { _tz?: string; _user_id: string }
        Returns: Json
      }
      metric_admin_users: {
        Args: {
          _include_internal?: boolean
          _limit?: number
          _offset?: number
          _query?: string
          _segment?: Json
          _sort?: string
          _tz?: string
        }
        Returns: {
          ai_cost_usd: number
          country: string
          industry: string
          is_internal: boolean
          last_active_at: string
          mode: string
          plan: string
          role: string
          signed_up_at: string
          status: string
          user_id: string
        }[]
      }
      metric_adoption: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          actions: number
          actions_per_user: number
          active_users: number
          pct: number
          section: string
          users: number
        }[]
      }
      metric_ai_top_spaces: {
        Args: {
          _from: string
          _include_internal?: boolean
          _limit?: number
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          calls: number
          cost_usd: number
          plan: string
          space_id: string
          users: number
        }[]
      }
      metric_ai_top_users: {
        Args: {
          _from: string
          _include_internal?: boolean
          _limit?: number
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          calls: number
          cost_usd: number
          plan: string
          user_id: string
        }[]
      }
      metric_ai_usage: {
        Args: {
          _by?: string
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          cache_read_tokens: number
          cache_write_tokens: number
          calls: number
          cost_usd: number
          failed: number
          input_tokens: number
          key: string
          output_tokens: number
          p50_ms: number
          p95_ms: number
          users: number
        }[]
      }
      metric_call_time: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          callers: number
          hours: number
          hours_per_caller: number
          meetings: number
          meetings_per_hour: number
        }[]
      }
      metric_check_event: { Args: { _event: string }; Returns: undefined }
      metric_check_prop: { Args: { _prop: string }; Returns: undefined }
      metric_check_range: {
        Args: { _from: string; _to: string }
        Returns: undefined
      }
      metric_check_segment: { Args: { _segment: Json }; Returns: undefined }
      metric_cohorts: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
          _weeks?: number
        }
        Returns: {
          active_users: number
          cohort_size: number
          cohort_week: string
          pct: number
          week: number
        }[]
      }
      metric_cost_inputs: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          active_users: number
          ai_calls: number
          ai_cost_usd: number
          emails_sent: number
          places_requests: number
          plan: string
          users: number
        }[]
      }
      metric_cron_runs: {
        Args: Record<PropertyKey, never>
        Returns: {
          failures_7d: number
          job: string
          last_duration_ms: number
          last_ok: boolean
          last_run_at: string
          runs_7d: number
        }[]
      }
      metric_daily_keys: {
        Args: Record<PropertyKey, never>
        Returns: {
          device: boolean
          metric_key: string
          segmentable: boolean
        }[]
      }
      metric_daily_value: {
        Args: {
          _day: string
          _device?: string
          _metric: string
          _tz: string
          _users: string[]
        }
        Returns: number
      }
      metric_day_start: { Args: { _day: string; _tz: string }; Returns: string }
      metric_distribution: {
        Args: {
          _include_internal?: boolean
          _kind: string
          _segment?: Json
          _tz?: string
        }
        Returns: {
          key: string
          users: number
          value: number
        }[]
      }
      metric_event_breakdown: {
        Args: {
          _by: string
          _calc: string
          _event: string
          _filter?: Json
          _from: string
          _include_internal?: boolean
          _limit?: number
          _prop?: string
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          key: string
          value: number
        }[]
      }
      metric_event_key: {
        Args: {
          _by: string
          _device: string
          _locale: string
          _mode: string
          _plan: string
          _props: Json
        }
        Returns: string
      }
      metric_event_number: {
        Args: {
          _created_at: string
          _prop: string
          _props: Json
          _user: string
        }
        Returns: number
      }
      metric_event_percentiles: {
        Args: {
          _by?: string
          _event: string
          _filter?: Json
          _from: string
          _include_internal?: boolean
          _prop: string
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          average: number
          key: string
          n: number
          p50: number
          p90: number
          p95: number
        }[]
      }
      metric_event_series: {
        Args: {
          _calc: string
          _event: string
          _filter?: Json
          _from: string
          _grain?: string
          _include_internal?: boolean
          _prop?: string
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          bucket: string
          value: number
        }[]
      }
      metric_funnel: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          median_hours_from_previous: number
          median_hours_from_start: number
          pct_of_previous: number
          pct_of_start: number
          step: number
          step_key: string
          users: number
        }[]
      }
      metric_generation_keywords: {
        Args: { _from: string; _limit?: number; _to: string }
        Returns: {
          keyword: string
          searches: number
        }[]
      }
      metric_jarvis_conversations: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          conversations: number
          median_messages_per_conversation: number
          messages_per_user: number
          user_messages: number
          users: number
        }[]
      }
      metric_mcp_accounts: {
        Args: {
          _filter?: string
          _include_internal?: boolean
          _limit?: number
          _offset?: number
          _segment?: Json
          _sort?: string
          _user?: string
        }
        Returns: {
          calls_30d: number
          clients: string[]
          connected: boolean
          connected_at: string
          last_used_at: string
          level: string
          total: number
          user_id: string
        }[]
      }
      metric_mcp_adoption: {
        Args: { _include_internal?: boolean; _segment?: Json }
        Returns: Json
      }
      metric_mcp_funnel: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
        }
        Returns: Json
      }
      metric_money_by_currency: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          average: number
          currency: string
          items: number
          metric: string
          total: number
        }[]
      }
      metric_mrr: {
        Args: { _include_internal?: boolean; _segment?: Json; _tz?: string }
        Returns: {
          accounts: number
          key: string
          value: number
        }[]
      }
      metric_payments: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          failed_payments: number
          key: string
          paying_accounts: number
          refunded: number
          revenue: number
        }[]
      }
      metric_precomputed_segments: {
        Args: Record<PropertyKey, never>
        Returns: Json[]
      }
      metric_promo_conversion: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          paying: number
          pct: number
          redeemed: number
        }[]
      }
      metric_retention: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          day_n: number
          eligible: number
          pct: number
          retained: number
        }[]
      }
      metric_segment_has_user_keys: {
        Args: { _segment: Json }
        Returns: boolean
      }
      metric_segment_key: {
        Args: { _include_internal: boolean; _segment: Json }
        Returns: Json
      }
      metric_series: {
        Args: {
          _from: string
          _include_internal?: boolean
          _metrics: string[]
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          day: string
          metric_key: string
          value: number
        }[]
      }
      metric_sessions: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          median_minutes: number
          minutes_per_user_day: number
          p90_minutes: number
          sessions: number
          sessions_per_user_day: number
          sessions_per_user_week: number
          users: number
        }[]
      }
      metric_signup_conversion: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          paying: number
          pct: number
          signups: number
          source: string
        }[]
      }
      metric_trial_conversion: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          trial_paid_pct: number
          trials_ended: number
          trials_paid: number
        }[]
      }
      metric_trials: {
        Args: { _include_internal?: boolean; _segment?: Json; _tz?: string }
        Returns: {
          converted: number
          ending_this_week: number
          expired: number
          running: number
        }[]
      }
      metric_usage_heatmap: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          events: number
          hour: number
          users: number
          weekday: number
        }[]
      }
      metric_user_dims: {
        Args: { _tz?: string }
        Returns: {
          country: string
          industry: string
          is_internal: boolean
          locale: string
          mode: string
          plan: string
          role: string
          signed_up_at: string
          signup_week: string
          user_id: string
        }[]
      }
      metric_users: {
        Args: { _include_internal?: boolean; _segment?: Json; _tz?: string }
        Returns: string[]
      }
      metric_waitlist: {
        Args: { _from: string; _to: string; _tz?: string }
        Returns: {
          confirm_rate: number
          confirmed: number
          converted: number
          joined: number
        }[]
      }
      metric_workers: {
        Args: {
          _from: string
          _include_internal?: boolean
          _segment?: Json
          _to: string
          _tz?: string
        }
        Returns: {
          active_workers: number
          invites_accepted: number
          invites_expired: number
          invites_sent: number
          owners_with_workers: number
          workers: number
          workers_per_owner: number
        }[]
      }
      metrics_timezone: { Args: Record<PropertyKey, never>; Returns: string }
      milestone_access_list: {
        Args: { _milestone: string }
        Returns: {
          avatar_url: string
          can_reshare: boolean
          created_by: string
          entry: string
          group_id: string
          member_count: number
          name: string
          role: string
          share_id: string
          source: string
          target_kind: string
          user_id: string
        }[]
      }
      milestone_assigned: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      milestone_can_edit: { Args: { _milestone: string }; Returns: boolean }
      milestone_my_role: {
        Args: { _milestone: string }
        Returns: {
          author: boolean
          can_share: boolean
          company_access: string
          role: string
        }[]
      }
      milestone_reach: { Args: { _level: string }; Returns: string[] }
      milestone_reach_of: {
        Args: { _user: string }
        Returns: {
          can_edit: boolean
          milestone_id: string
        }[]
      }
      milestone_share_remove: {
        Args: { _milestone: string; _share?: string }
        Returns: undefined
      }
      milestone_share_set: {
        Args: {
          _milestone: string
          _role: string
          _target: string
          _target_kind: string
        }
        Returns: undefined
      }
      move_contact: {
        Args: { _answers?: Json; _contact_id: string; _to_table_id: string }
        Returns: {
          answers: NonNullable<Json>
          contact_id: string
          created_at: string
          id: string
          moved_at: string
          table_id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "contact_table_entries"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      move_task: {
        Args: { _parent_id: string; _position: number; _task_id: string }
        Returns: undefined
      }
      my_archived_spaces: {
        Args: Record<PropertyKey, never>
        Returns: {
          archived_at: string
          company_name: string
          restorable: boolean
          space_id: string
        }[]
      }
      my_spaces: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_name: string
          logo_url: string
          owner_name: string
          role: string
          space_id: string
          worker_id: string
        }[]
      }
      my_worker_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_worker_invites: {
        Args: { _user?: string }
        Returns: {
          company_name: string
          created_at: string
          expires_at: string
          grants: Json
          invite_id: string
          job_title: string
          logo_url: string
          owner_name: string
          rewards: Json
          space_id: string
        }[]
      }
      new_invite_code: { Args: Record<PropertyKey, never>; Returns: string }
      new_public_id: { Args: Record<PropertyKey, never>; Returns: string }
      new_theme_share_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      next_invoice_number: {
        Args: { _issued_on: string; _ws: string }
        Returns: string
      }
      normalize_phone: { Args: { _phone: string }; Returns: string }
      note_access_list: {
        Args: { _folder?: string; _note?: string }
        Returns: {
          avatar_url: string
          can_reshare: boolean
          created_by: string
          entry: string
          group_id: string
          member_count: number
          name: string
          role: string
          share_id: string
          source: string
          target_kind: string
          user_id: string
        }[]
      }
      note_collab_save: {
        Args: {
          _authors?: string[]
          _base: number
          _content: Json
          _content_text: string
          _kind: string
          _note: string
          _title: string
          _ydoc: string
        }
        Returns: {
          kind: string
          status: string
          version: number
          ydoc: string
        }[]
      }
      note_collab_topic_allowed: {
        Args: { _send: boolean; _topic: string }
        Returns: boolean
      }
      note_folder_exists: { Args: { _folder: string }; Returns: boolean }
      note_folder_roles_of: {
        Args: { _only?: string; _user: string }
        Returns: {
          can_reshare: boolean
          folder_id: string
          role: string
        }[]
      }
      note_folder_writable: {
        Args: { _folder: string; _space: string }
        Returns: boolean
      }
      note_folders_list: {
        Args: { _space: string }
        Returns: {
          can_reshare: boolean
          color: string
          id: string
          name: string
          owner_id: string
          owner_name: string
          parent_id: string
          position: number
          role: string
          shared: boolean
        }[]
      }
      note_mention_states: {
        Args: { _note: string }
        Returns: {
          target_id: string
          target_type: string
        }[]
      }
      note_my_folder_roles: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_reshare: boolean
          folder_id: string
          role: string
        }[]
      }
      note_my_roles: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_reshare: boolean
          note_id: string
          role: string
        }[]
      }
      note_notification_labels: {
        Args: { _ids: string[] }
        Returns: {
          actor_name: string
          id: string
          title: string
        }[]
      }
      note_people: {
        Args: { _folder?: string; _note?: string }
        Returns: {
          avatar_url: string
          name: string
          role: string
          user_id: string
        }[]
      }
      note_role: {
        Args: { _note: string }
        Returns: {
          can_reshare: boolean
          dismissed: boolean
          role: string
        }[]
      }
      note_roles_of: {
        Args: { _only?: string; _user: string }
        Returns: {
          can_reshare: boolean
          note_id: string
          role: string
        }[]
      }
      note_share_groups: {
        Args: { _space: string }
        Returns: {
          color: string
          id: string
          member_count: number
          name: string
        }[]
      }
      note_share_remove: { Args: { _share: string }; Returns: boolean }
      note_share_set: {
        Args: {
          _can_reshare?: boolean
          _folder: string
          _note: string
          _role: string
          _target: string
          _target_kind: string
        }
        Returns: string
      }
      note_version_checkpoint: { Args: { _note: string }; Returns: undefined }
      note_versions_list: {
        Args: { _limit?: number; _note: string }
        Returns: {
          author_names: string[]
          created_at: string
          excerpt: string
          id: string
          kind: string
          saved_by: string
          saved_by_name: string
          title: string
          updated_at: string
        }[]
      }
      notes_hand_over: {
        Args: { _space: string; _user: string; _worker: string }
        Returns: number
      }
      notes_list: {
        Args: { _space: string }
        Returns: {
          can_reshare: boolean
          created_at: string
          folder_id: string
          folder_private: boolean
          id: string
          is_demo: boolean
          kind: string
          owner_id: string
          owner_name: string
          pinned: boolean
          preview: string
          role: string
          shared: boolean
          title: string
          updated_at: string
        }[]
      }
      offer_assign_number: { Args: { _offer: string }; Returns: string }
      offer_badges: {
        Args: { _space: string }
        Returns: {
          deal_id: string
          offer_id: string
          status: string
          superseded: boolean
          valid_until: string
          version: number
        }[]
      }
      offer_count: { Args: { _deal: string }; Returns: number }
      offer_items_valid: { Args: { _items: Json }; Returns: boolean }
      offer_mark_sent: {
        Args: { _offer: string; _token_hash: string }
        Returns: {
          contact_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          customer: NonNullable<Json>
          deal_id: string
          decided_at: string | null
          decision_message: string | null
          decision_name: string | null
          discount_kind: string | null
          discount_total: number
          discount_value: number | null
          id: string
          items: NonNullable<Json>
          items_total: number
          last_sent_at: string | null
          locale: string
          number: string | null
          public_token_hash: string | null
          root_id: string | null
          sent_at: string | null
          snapshot: NonNullable<Json>
          status: string
          subtotal: number
          superseded_by: string | null
          title: string
          total: number
          updated_at: string
          user_id: string
          valid_until: string | null
          vat_mode: string
          vat_total: number
          version: number
          view_count: number
          viewed_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "offers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      offer_new_version: {
        Args: { _offer: string }
        Returns: {
          contact_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          customer: NonNullable<Json>
          deal_id: string
          decided_at: string | null
          decision_message: string | null
          decision_name: string | null
          discount_kind: string | null
          discount_total: number
          discount_value: number | null
          id: string
          items: NonNullable<Json>
          items_total: number
          last_sent_at: string | null
          locale: string
          number: string | null
          public_token_hash: string | null
          root_id: string | null
          sent_at: string | null
          snapshot: NonNullable<Json>
          status: string
          subtotal: number
          superseded_by: string | null
          title: string
          total: number
          updated_at: string
          user_id: string
          valid_until: string | null
          vat_mode: string
          vat_total: number
          version: number
          view_count: number
          viewed_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "offers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      offer_notification_labels: {
        Args: { _ids: string[] }
        Returns: {
          client_name: string
          deal_title: string
          id: string
          offer_number: string
        }[]
      }
      offer_notify: {
        Args: {
          _kind: string
          _row: Omit<
            Database["public"]["Tables"]["offers"]["Row"],
            Database["public"]["Tables"]["offers"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      offer_public_decide: {
        Args: {
          _accept: boolean
          _message: string
          _name: string
          _selected: string[]
          _token_hash: string
        }
        Returns: {
          contact_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          customer: NonNullable<Json>
          deal_id: string
          decided_at: string | null
          decision_message: string | null
          decision_name: string | null
          discount_kind: string | null
          discount_total: number
          discount_value: number | null
          id: string
          items: NonNullable<Json>
          items_total: number
          last_sent_at: string | null
          locale: string
          number: string | null
          public_token_hash: string | null
          root_id: string | null
          sent_at: string | null
          snapshot: NonNullable<Json>
          status: string
          subtotal: number
          superseded_by: string | null
          title: string
          total: number
          updated_at: string
          user_id: string
          valid_until: string | null
          vat_mode: string
          vat_total: number
          version: number
          view_count: number
          viewed_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "offers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      offer_public_view: { Args: { _token_hash: string }; Returns: string }
      offer_rate_take: {
        Args: { _client: string; _kind: string; _limit: number }
        Returns: undefined
      }
      offer_refs_ok: {
        Args: { _contact: string; _deal: string; _space: string }
        Returns: boolean
      }
      offer_require_sender: {
        Args: {
          _offer: Omit<
            Database["public"]["Tables"]["offers"]["Row"],
            Database["public"]["Tables"]["offers"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      offer_snapshot: { Args: { _space: string }; Returns: Json }
      offer_space_today: { Args: { _space: string }; Returns: string }
      offer_totals: {
        Args: {
          _discount_kind: string
          _discount_value: number
          _items: Json
          _vat_mode: string
        }
        Returns: Json
      }
      owned_spaces: { Args: Record<PropertyKey, never>; Returns: string[] }
      owned_spaces_cap: { Args: Record<PropertyKey, never>; Returns: number }
      pause_prospecting: {
        Args: Record<PropertyKey, never>
        Returns: {
          actor_id: string | null
          created_at: string
          end_reason: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at: string | null
          id: string
          started_at: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "prospecting_segments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      pause_work_session: {
        Args: { _worker_id: string }
        Returns: {
          created_at: string
          end_reason: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at: string | null
          id: string
          note: string | null
          owner_id: string
          started_at: string
          updated_at: string
          worker_id: string
        }
        SetofOptions: {
          from: "*"
          to: "work_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      payer_spaces: { Args: { _payer: string }; Returns: string[] }
      permission_action_valid: {
        Args: { _action: string; _section: string }
        Returns: boolean
      }
      permission_catalog: {
        Args: Record<PropertyKey, never>
        Returns: {
          action: string
          kind: string
          section: string
        }[]
      }
      permission_default: {
        Args: { _action: string; _section: string }
        Returns: boolean
      }
      permitted_spaces: {
        Args: { _action: string; _section: string }
        Returns: string[]
      }
      phone_calling_code: { Args: { _country: string }; Returns: string }
      phone_to_e164: {
        Args: { _country: string; _phone: string }
        Returns: string
      }
      plan_allows_custom_themes: {
        Args: { _account: string }
        Returns: boolean
      }
      plan_allows_mcp: { Args: { _space: string }; Returns: boolean }
      plan_catalog_count_ok: {
        Args: { _nullable: boolean; _value: Json }
        Returns: boolean
      }
      plan_catalog_feature_ok: { Args: { _value: Json }; Returns: boolean }
      plan_catalog_impact: {
        Args: { _payload: Json }
        Returns: {
          over_limit: number
          plan_key: string
          users: number
        }[]
      }
      plan_catalog_keys_ok: {
        Args: { _allowed: string[]; _value: Json }
        Returns: boolean
      }
      plan_catalog_money_ok: { Args: { _value: Json }; Returns: boolean }
      plan_catalog_number: { Args: { _value: Json }; Returns: number }
      plan_catalog_plan_ok: { Args: { _p: Json }; Returns: boolean }
      plan_catalog_same_currencies: {
        Args: { _a: Json; _b: Json }
        Returns: boolean
      }
      plan_catalog_text_ok: {
        Args: { _max: number; _min: number; _value: Json }
        Returns: boolean
      }
      plan_overage: {
        Args: { _owner: string }
        Returns: {
          over_since: string
          plan_key: string
          read_only_from: string
          storage_bytes: number
          storage_limit_bytes: number
          workers_limit: number
          workers_used: number
        }[]
      }
      post_due_recurring_payments: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      presence_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_seen_at: string
          space_id: string
          user_id: string
        }[]
      }
      presence_shown: { Args: { _user: string }; Returns: boolean }
      presence_topic_allowed: { Args: { _topic: string }; Returns: boolean }
      presence_touch: { Args: { _leaving?: boolean }; Returns: undefined }
      promo_account_status: { Args: { _user_id: string }; Returns: Json }
      promo_check: { Args: { _code: string }; Returns: Json }
      promo_code_state: { Args: { _code_id: string }; Returns: string }
      promo_redeem: {
        Args: { _code: string; _source: string; _user_id: string }
        Returns: Json
      }
      prospecting_daily_seconds: {
        Args: { _actor?: string; _from: string; _timezone: string; _to: string }
        Returns: {
          day: string
          seconds: number
        }[]
      }
      prospecting_effective_end: {
        Args: {
          _segment: Omit<
            Database["public"]["Tables"]["prospecting_segments"]["Row"],
            Database["public"]["Tables"]["prospecting_segments"]["ComputedFields"]
          >
        }
        Returns: string
      }
      prospecting_last_activity_at: {
        Args: {
          _segment: Omit<
            Database["public"]["Tables"]["prospecting_segments"]["Row"],
            Database["public"]["Tables"]["prospecting_segments"]["ComputedFields"]
          >
        }
        Returns: string
      }
      prospecting_record: {
        Args: { _timezone: string }
        Returns: {
          is_record: boolean
          previous_best: number
          seconds: number
        }[]
      }
      prospecting_seconds_for_day: {
        Args: { _day: string; _timezone: string }
        Returns: number
      }
      prospecting_status: {
        Args: { _timezone: string }
        Returns: {
          idle_closed_at: string
          idle_deadline: string
          running: boolean
          segment_started_at: string
          server_now: string
          today_seconds: number
        }[]
      }
      published_plan: { Args: { _key: string }; Returns: Json }
      purge_activity_log: { Args: Record<PropertyKey, never>; Returns: number }
      purge_analytics: {
        Args: { _before?: string }
        Returns: {
          events: number
          keywords: number
          sessions: number
          usage: number
        }[]
      }
      purge_bug_report_uploads: {
        Args: { _limit?: number }
        Returns: {
          path: string
        }[]
      }
      purge_deleted_notes: { Args: Record<PropertyKey, never>; Returns: number }
      purge_email_log: { Args: Record<PropertyKey, never>; Returns: number }
      purge_error_events: { Args: Record<PropertyKey, never>; Returns: number }
      purge_guide: { Args: Record<PropertyKey, never>; Returns: number }
      purge_mcp: { Args: Record<PropertyKey, never>; Returns: number }
      purge_task_leftovers: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      purge_trash: { Args: Record<PropertyKey, never>; Returns: number }
      record_origin: {
        Args: Record<PropertyKey, never>
        Returns: {
          client: string
          via: string
        }[]
      }
      record_worker_payment: {
        Args: {
          _amount: number
          _note: string
          _paid_at: string
          _worker_id: string
        }
        Returns: {
          amount: number
          created_at: string
          currency: string
          id: string
          note: string | null
          owner_id: string
          paid_at: string
          transaction_id: string | null
          updated_at: string
          worker_id: string
        }
        SetofOptions: {
          from: "*"
          to: "worker_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      recurring_next_due: {
        Args: {
          _due_day?: number
          _frequency: Database["public"]["Enums"]["recurring_frequency"]
          _from: string
        }
        Returns: string
      }
      refresh_call_time_stats: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_metrics_daily: { Args: { _day: string }; Returns: number }
      remove_contact_table: {
        Args: { _move_to?: string; _table_id: string }
        Returns: undefined
      }
      remove_stage: {
        Args: { _move_to?: string; _stage_id: string }
        Returns: undefined
      }
      replace_reward_rules: { Args: { _rules: Json }; Returns: number }
      requested_space: { Args: Record<PropertyKey, never>; Returns: string }
      require_invoice_editor: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      revoke_pending_rewards: {
        Args: {
          _source_ref: string
          _trigger: Database["public"]["Enums"]["reward_trigger"]
        }
        Returns: undefined
      }
      reward_add_manual: {
        Args: {
          _amount: number
          _currency: string
          _note: string
          _occurred_on: string
          _source_id?: string
          _source_kind?: string
          _worker_id: string
        }
        Returns: string
      }
      reward_bonus_sync: {
        Args: { _at: string; _rule_id: string }
        Returns: undefined
      }
      reward_can_manage: {
        Args: { _space: string; _worker: string }
        Returns: boolean
      }
      reward_candidates: {
        Args: { _actor: string; _record: string[]; _space: string }
        Returns: {
          did: boolean
          on_record: boolean
          worker: string
        }[]
      }
      reward_capped: {
        Args: {
          _amount: number
          _at: string
          _cap: number
          _currency: string
          _rule_id: string
          _space: string
        }
        Returns: number
      }
      reward_contact_facts: { Args: { _contact: string }; Returns: Json }
      reward_convert_legacy_rules: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      reward_correct: {
        Args: {
          _entry: Omit<
            Database["public"]["Tables"]["reward_entries"]["Row"],
            Database["public"]["Tables"]["reward_entries"]["ComputedFields"]
          >
          _note: string
        }
        Returns: undefined
      }
      reward_deal_people: { Args: { _deal: string }; Returns: string[] }
      reward_default_who: { Args: { _event: string }; Returns: string }
      reward_definition_ok: { Args: { _d: Json }; Returns: boolean }
      reward_entry_update: {
        Args: { _amount: number; _id: string; _note: string }
        Returns: undefined
      }
      reward_event: {
        Args: {
          _at: string
          _note: string
          _rule_kind: string
          _source_id: string
          _source_kind: string
          _units?: number
          _worker: string
        }
        Returns: undefined
      }
      reward_fire: {
        Args: {
          _at: string
          _mode?: string
          _s: Json
          _source_id: string
          _source_kind: string
          _worker: string
        }
        Returns: undefined
      }
      reward_fire_people: {
        Args: {
          _actor: string
          _at: string
          _record: string[]
          _s: Json
          _source_id: string
          _source_kind: string
          _space: string
        }
        Returns: undefined
      }
      reward_history: {
        Args: { _days?: number; _worker: string }
        Returns: Json
      }
      reward_legacy_definition: {
        Args: {
          _amount: number
          _cap: number
          _filter: Json
          _kind: string
          _percent: number
          _space: string
        }
        Returns: Json
      }
      reward_manager_in: { Args: { _space: string }; Returns: boolean }
      reward_money_ok: {
        Args: { _max: number; _v: Json; _zero?: boolean }
        Returns: boolean
      }
      reward_owner_has_plan: { Args: { _space: string }; Returns: boolean }
      reward_payout_create: {
        Args: {
          _entry_ids: string[]
          _note: string
          _paid_on: string
          _row_label: string
          _worker_id: string
        }
        Returns: string
      }
      reward_person: {
        Args: { _worker: string }
        Returns: {
          account_id: string
          is_owner: boolean
          name: string
          space_id: string
        }[]
      }
      reward_plan_for: {
        Args: { _at: string; _worker: string }
        Returns: {
          active_from: string | null
          active_to: string | null
          approval: string
          created_at: string
          created_by: string | null
          currency: string
          id: string
          name: string
          notes: string | null
          space_id: string
          updated_at: string
          worker_id: string
          worker_ref: string | null
        }
        SetofOptions: {
          from: "*"
          to: "reward_plans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reward_plan_refs: { Args: { _worker: string }; Returns: Json }
      reward_reconcile: {
        Args: {
          _mode?: string
          _source_id: string
          _source_kind: string
          _space: string
          _wishes: Database["public"]["CompositeTypes"]["reward_wish"][]
        }
        Returns: undefined
      }
      reward_resync_planned: { Args: { _worker: string }; Returns: undefined }
      reward_review: {
        Args: { _action: string; _ids: string[] }
        Returns: number
      }
      reward_rule_count: {
        Args: { _at: string; _rule: string; _space: string }
        Returns: number
      }
      reward_rule_is_valid: { Args: { _rule: Json }; Returns: boolean }
      reward_rule_matches: {
        Args: { _d: Json; _plan_currency: string; _s: Json; _zone: string }
        Returns: boolean
      }
      reward_rule_ok: {
        Args: {
          _amount: number
          _cap: number
          _filter: Json
          _kind: string
          _percent: number
        }
        Returns: boolean
      }
      reward_rule_once: { Args: { _d: Json }; Returns: boolean }
      reward_run_monthly: { Args: Record<PropertyKey, never>; Returns: number }
      reward_set_price: {
        Args: {
          _amount: number
          _currency: string
          _source_id: string
          _source_kind: string
          _worker_id?: string
        }
        Returns: undefined
      }
      reward_side_ok: { Args: { _modes: string[]; _s: Json }; Returns: boolean }
      reward_status_for: {
        Args: {
          _plan: Omit<
            Database["public"]["Tables"]["reward_plans"]["Row"],
            Database["public"]["Tables"]["reward_plans"]["ComputedFields"]
          >
        }
        Returns: string
      }
      reward_sync_crm_task: {
        Args: { _id: string; _space: string }
        Returns: undefined
      }
      reward_sync_deal: {
        Args: { _id: string; _space: string }
        Returns: undefined
      }
      reward_sync_milestone: {
        Args: { _id: string; _space: string }
        Returns: undefined
      }
      reward_sync_task: {
        Args: { _id: string; _space: string }
        Returns: undefined
      }
      reward_sync_worker_task: {
        Args: { _id: string; _space: string }
        Returns: undefined
      }
      reward_task_wishes: {
        Args: {
          _at: string
          _done: boolean
          _note: string
          _on_time: boolean
          _price: number
          _price_currency: string
          _worker: string
        }
        Returns: Database["public"]["CompositeTypes"]["reward_wish"][]
      }
      reward_task_wishes_for: {
        Args: {
          _at: string
          _done: boolean
          _facts: Json
          _kind: string
          _note: string
          _on_time: boolean
          _price: number
          _price_currency: string
          _record: string
          _self: string
        }
        Returns: Database["public"]["CompositeTypes"]["reward_wish"][]
      }
      reward_totals: {
        Args: { _from: string; _until: string; _worker_id?: string }
        Returns: {
          approved: number
          approved_count: number
          currency: string
          earned: number
          paid: number
          pending: number
          pending_count: number
          planned: number
          planned_count: number
          worker_id: string
        }[]
      }
      reward_undo_meeting_call: {
        Args: { _contact: string; _space: string }
        Returns: undefined
      }
      reward_undo_move: {
        Args: {
          _event: string
          _from: string
          _space: string
          _subject: string
          _to: string
        }
        Returns: undefined
      }
      reward_undo_source: {
        Args: { _all: boolean; _source_id: string; _source_kind: string }
        Returns: undefined
      }
      reward_wishes_for: {
        Args: { _at: string; _s: Json; _status?: string; _worker: string }
        Returns: Database["public"]["CompositeTypes"]["reward_wish"][]
      }
      reward_worker_of: {
        Args: { _account: string; _space: string }
        Returns: string
      }
      reward_zone: { Args: { _space: string }; Returns: string }
      scheduler_book: {
        Args: {
          _answers: Json
          _booking: string
          _client_hash: string
          _company: string
          _email: string
          _locale: string
          _name: string
          _new_token_hash: string
          _phone: string
          _time_zone: string
          _token_hash: string
        }
        Returns: Json
      }
      scheduler_book_app: {
        Args: {
          _booking: string
          _company: string
          _contact: string
          _deal?: string
          _email: string
          _locale: string
          _name: string
          _new_token_hash: string
          _phone: string
          _time_zone: string
          _token_hash: string
        }
        Returns: Json
      }
      scheduler_booking_counts: {
        Args: { _since: string }
        Returns: {
          bookings: number
          event_type_id: string
        }[]
      }
      scheduler_booking_effects: {
        Args: {
          _booking: string
          _confirming: boolean
          _country?: string
          _deal_title: string
          _description: string
          _location: string
          _title: string
        }
        Returns: Json
      }
      scheduler_calendar_sources_valid: {
        Args: { _value: Json }
        Returns: boolean
      }
      scheduler_cancel: {
        Args: { _booking: string; _by: string; _reason: string }
        Returns: Json
      }
      scheduler_cleanup: { Args: Record<PropertyKey, never>; Returns: number }
      scheduler_confirm: { Args: { _booking: string }; Returns: Json }
      scheduler_decline: {
        Args: { _booking: string; _reason: string }
        Returns: Json
      }
      scheduler_dismiss_survey: {
        Args: { _booking: string }
        Returns: undefined
      }
      scheduler_handle_available: {
        Args: { _handle: string; _profile?: string }
        Returns: boolean
      }
      scheduler_handle_ok: { Args: { _handle: string }; Returns: boolean }
      scheduler_hold: {
        Args: {
          _client_hash: string
          _guest_time_zone?: string
          _release?: string
          _starts_at: string
          _token_hash: string
          _type: string
        }
        Returns: Json
      }
      scheduler_hold_app: {
        Args: {
          _actor: string
          _force?: boolean
          _release?: string
          _source: string
          _starts_at: string
          _token_hash: string
          _type: string
        }
        Returns: Json
      }
      scheduler_hold_extend: {
        Args: { _booking: string; _token_hash: string }
        Returns: string
      }
      scheduler_host_active: {
        Args: { _space: string; _user: string }
        Returns: boolean
      }
      scheduler_host_busy: {
        Args: {
          _after: number
          _before: number
          _end: string
          _except: string
          _host: string
          _start: string
        }
        Returns: boolean
      }
      scheduler_host_lock: { Args: { _host: string }; Returns: undefined }
      scheduler_link_task: {
        Args: {
          _booking: string
          _description: string
          _due_at: string
          _title: string
        }
        Returns: string
      }
      scheduler_new_room: { Args: Record<PropertyKey, never>; Returns: string }
      scheduler_profile_owner: {
        Args: { _profile: string }
        Returns: Record<string, unknown>
      }
      scheduler_questions_valid: {
        Args: { _questions: Json }
        Returns: boolean
      }
      scheduler_random_handle: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      scheduler_rate_take: {
        Args: { _client: string; _kind: string; _limit: number }
        Returns: undefined
      }
      scheduler_reminders_valid: {
        Args: { _reminders: Json }
        Returns: boolean
      }
      scheduler_reschedule: {
        Args: { _booking: string; _starts_at: string }
        Returns: Json
      }
      scheduler_set_meeting_link: {
        Args: { _booking: string; _link: string }
        Returns: Json
      }
      scheduler_set_no_show: {
        Args: { _booking: string; _no_show: boolean }
        Returns: Json
      }
      scheduler_time_zone_ok: { Args: { _zone: string }; Returns: boolean }
      scheduler_tone_ok: { Args: { _tone: string }; Returns: boolean }
      scheduler_types_limit: { Args: { _space: string }; Returns: number }
      scheduler_types_limit_of: { Args: { _space: string }; Returns: number }
      scope_contact_spaces: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      scope_contact_tables: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      scope_deal_visible: {
        Args: {
          _assignee: string
          _deal: string
          _space: string
          _stage: string
        }
        Returns: boolean
      }
      scope_own_contact_spaces: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      scope_reachable_tables: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      scope_stage_spaces: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      scope_stages: { Args: Record<PropertyKey, never>; Returns: string[] }
      scope_table_spaces: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      search_doc: { Args: { _parts: string[] }; Returns: string }
      search_matches: {
        Args: {
          _amount_digits: string
          _kind: string
          _limit: number
          _phones: string[]
          _q: string
        }
        Returns: {
          id: string
          rank: number
        }[]
      }
      search_norm: { Args: { _value: string }; Returns: string }
      search_notes: {
        Args: { _limit?: number; _query: string; _space?: string }
        Returns: {
          data: Json
          id: string
          rank: number
          title: string
        }[]
      }
      search_rank: {
        Args: { _doc: string; _q: string; _title: string }
        Returns: number
      }
      section_access_approve: {
        Args: { _section: string; _worker: string }
        Returns: boolean
      }
      section_access_request: { Args: { _section: string }; Returns: boolean }
      section_spaces: {
        Args: { _level: string; _section: string }
        Returns: string[]
      }
      server_via_key: { Args: Record<PropertyKey, never>; Returns: string }
      set_deposit_stage: {
        Args: { _percent?: number; _stage_id: string }
        Returns: undefined
      }
      settle_idle_work_sessions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      space_archive: { Args: { _space: string }; Returns: string }
      space_archived: { Args: { _space: string }; Returns: boolean }
      space_can_create: {
        Args: Record<PropertyKey, never>
        Returns: {
          cap: number
          owned: number
        }[]
      }
      space_create_finish: {
        Args: {
          _currency: string
          _industry: string
          _locale: string
          _name: string
          _person: string
          _space: string
        }
        Returns: undefined
      }
      space_leave: { Args: { _space: string }; Returns: string }
      space_member_by_email: {
        Args: { _email: string; _space: string }
        Returns: string
      }
      space_member_of: {
        Args: { _space: string; _user: string }
        Returns: boolean
      }
      space_payer: { Args: { _space: string }; Returns: string }
      space_person_name: {
        Args: { _space: string; _user: string }
        Returns: string
      }
      space_rename: { Args: { _name: string; _space: string }; Returns: string }
      space_restore: { Args: { _space: string }; Returns: undefined }
      start_prospecting: {
        Args: Record<PropertyKey, never>
        Returns: {
          actor_id: string | null
          created_at: string
          end_reason: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at: string | null
          id: string
          started_at: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "prospecting_segments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      start_work_session: {
        Args: { _worker_id: string }
        Returns: {
          created_at: string
          end_reason: Database["public"]["Enums"]["session_end_reason"] | null
          ended_at: string | null
          id: string
          note: string | null
          owner_id: string
          started_at: string
          updated_at: string
          worker_id: string
        }
        SetofOptions: {
          from: "*"
          to: "work_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      subscription_cancel: {
        Args: { _note?: string; _reason: string; _user_id: string }
        Returns: Json
      }
      subscription_expired: {
        Args: {
          _cancel_at_period_end: boolean
          _period_end: string
          _status: Database["public"]["Enums"]["subscription_status"]
          _trial_ends_at: string
        }
        Returns: boolean
      }
      subscription_request_change: {
        Args: { _billing: string; _plan_key: string; _user_id: string }
        Returns: Json
      }
      subscription_resume: { Args: { _user_id: string }; Returns: Json }
      subscription_set_add_on: {
        Args: { _key: string; _on: boolean; _user_id: string }
        Returns: Json
      }
      subscription_usage: {
        Args: { _owner: string }
        Returns: {
          storage_bytes: number
          workers: number
        }[]
      }
      task_assigned_of: {
        Args: { _user: string }
        Returns: {
          direct: boolean
          milestone_id: string
          task_id: string
        }[]
      }
      task_assignee_valid: {
        Args: { _space: string; _user: string }
        Returns: boolean
      }
      task_badges: {
        Args: { _ids: string[]; _kind: string }
        Returns: {
          blocker_assignee: string
          blocker_id: string
          blocker_kind: string
          blocker_title: string
          blockers_open: number
          comments: number
          files: number
          links: number
          open_reviews: number
          task_id: string
          unread: number
        }[]
      }
      task_comment_resolve: {
        Args: { _comment: string; _resolved?: boolean }
        Returns: string
      }
      task_comments_resolve_all: {
        Args: { _id: string; _kind: string }
        Returns: number
      }
      task_deadline_notifications: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      task_dependency_remove: { Args: { _id: string }; Returns: boolean }
      task_dependency_set: {
        Args: {
          _blocked: string
          _blocked_kind: string
          _blocker: string
          _blocker_kind: string
        }
        Returns: string
      }
      task_editable: { Args: { _id: string; _kind: string }; Returns: boolean }
      task_email_claim: {
        Args: {
          _ids: string[]
          _task_id: string
          _task_kind: string
          _user: string
          _window_minutes?: number
        }
        Returns: string[]
      }
      task_email_digest_claim: {
        Args: { _ids: string[]; _user: string }
        Returns: string[]
      }
      task_email_release: { Args: { _ids: string[] }; Returns: undefined }
      task_facts: {
        Args: { _id: string; _kind: string }
        Returns: {
          assignee: string
          demo: boolean
          done: boolean
          giver: string
          space_id: string
          title: string
        }[]
      }
      task_file_space_writable: { Args: { _path: string }; Returns: boolean }
      task_file_task: {
        Args: { _path: string }
        Returns: {
          task_id: string
          task_kind: string
        }[]
      }
      task_file_visible: { Args: { _path: string }; Returns: boolean }
      task_kind_ok: { Args: { _kind: string }; Returns: boolean }
      task_link_kind: { Args: { _url: string }; Returns: string }
      task_mark_seen: {
        Args: { _id: string; _kind: string }
        Returns: undefined
      }
      task_mine: { Args: Record<PropertyKey, never>; Returns: string[] }
      task_notification_labels: {
        Args: { _ids: string[] }
        Returns: {
          actor_name: string
          id: string
          milestone_id: string
          task_title: string
        }[]
      }
      task_notifications_visible: {
        Args: { _ids: string[] }
        Returns: string[]
      }
      task_notify: {
        Args: {
          _comment?: string
          _dedupe?: string
          _kind: string
          _task_id: string
          _task_kind: string
          _user: string
        }
        Returns: undefined
      }
      task_open_blockers: {
        Args: { _id: string; _kind: string }
        Returns: number
      }
      task_orphan_files: {
        Args: { _limit?: number }
        Returns: {
          path: string
        }[]
      }
      task_reach: { Args: Record<PropertyKey, never>; Returns: string[] }
      task_space: { Args: { _id: string; _kind: string }; Returns: string }
      task_space_any: { Args: { _id: string; _kind: string }; Returns: string }
      task_unblocked_for_me: {
        Args: { _since: string; _space: string }
        Returns: {
          task_id: string
          task_kind: string
          title: string
          unblocked_at: string
        }[]
      }
      task_viewers: { Args: { _id: string; _kind: string }; Returns: string[] }
      task_visible: { Args: { _id: string; _kind: string }; Returns: boolean }
      task_visible_to: {
        Args: { _id: string; _kind: string; _user: string }
        Returns: boolean
      }
      theme_available: { Args: { _theme: string }; Returns: boolean }
      timer_idle_interval: { Args: Record<PropertyKey, never>; Returns: string }
      touch_app_session: {
        Args: { _browser: string; _device: string; _user_id: string }
        Returns: string
      }
      tracked_link_click: {
        Args: { _code: string; _count?: boolean }
        Returns: {
          campaign: string
          channel: string
          code: string
          content: string
          target_path: string
        }[]
      }
      tracked_link_create: {
        Args: {
          _by: string
          _campaign: string
          _channel: string
          _content: string
          _ip_hash?: string
          _target: string
          _via: string
        }
        Returns: Json
      }
      trash_mark_restored: { Args: { _id: string }; Returns: boolean }
      trash_may_delete: {
        Args: { _id: string; _kind: string }
        Returns: boolean
      }
      trash_record: { Args: { _id: string; _kind: string }; Returns: string }
      trash_restore_record: {
        Args: { _id: string; _kind: string }
        Returns: boolean
      }
      trash_retention_days: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      tutorial_delete_demo: { Args: Record<PropertyKey, never>; Returns: Json }
      tutorial_delete_worker_demo: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      tutorial_instant: { Args: { _value: Json }; Returns: string }
      tutorial_seed_demo: { Args: { _payload: Json }; Returns: Json }
      tutorial_seed_worker_demo: { Args: { _payload: Json }; Returns: Json }
      tutorial_text: { Args: { _max: number; _value: Json }; Returns: string }
      tutorial_worker_space: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      user_today: { Args: { _user_id: string }; Returns: string }
      username_available: { Args: { _username: string }; Returns: boolean }
      username_blocked: { Args: { _name: string }; Returns: boolean }
      username_fit: { Args: { _value: string }; Returns: string }
      username_generate: {
        Args: { _email: string; _name: string; _self: string }
        Returns: string
      }
      username_name_of: {
        Args: { _display_name: string; _meta: Json }
        Returns: string
      }
      username_rule_words: {
        Args: Record<PropertyKey, never>
        Returns: {
          kind: string
          word: string
        }[]
      }
      username_slug: { Args: { _value: string }; Returns: string }
      username_suggestions: { Args: { _wanted: string }; Returns: string[] }
      username_taken: {
        Args: { _name: string; _self: string }
        Returns: boolean
      }
      valid_ai_caps: { Args: { _value: Json }; Returns: boolean }
      valid_calendar_sync: { Args: { _value: Json }; Returns: boolean }
      valid_custom_theme_tokens: { Args: { _t: Json }; Returns: boolean }
      valid_error_alerts: { Args: { _value: Json }; Returns: boolean }
      valid_feedback_rules: { Args: { _value: Json }; Returns: boolean }
      valid_grady_chat: { Args: { _value: Json }; Returns: boolean }
      valid_grady_models: { Args: { _value: Json }; Returns: boolean }
      valid_guide_seen: { Args: { _sections: string[] }; Returns: boolean }
      valid_jarvis_rules: { Args: { _value: Json }; Returns: boolean }
      valid_nav_prefs: { Args: { _p: Json }; Returns: boolean }
      valid_owned_spaces_cap: { Args: { _value: Json }; Returns: boolean }
      valid_plan_add_ons: { Args: { _value: Json }; Returns: boolean }
      valid_plan_catalog: { Args: { _payload: Json }; Returns: boolean }
      valid_showcase_mode: { Args: { _value: Json }; Returns: boolean }
      valid_theme_schedule: { Args: { _s: Json }; Returns: boolean }
      valid_trash_retention: { Args: { _value: Json }; Returns: boolean }
      valid_tutorial_state: { Args: { _state: Json }; Returns: boolean }
      valid_worker_billing: { Args: { _value: Json }; Returns: boolean }
      waitlist_invite_claim: {
        Args: { _include_internal?: boolean; _limit: number; _promo: string }
        Returns: {
          email: string
          id: string
          locale: string
        }[]
      }
      waitlist_invite_release: { Args: { _ids: string[] }; Returns: number }
      work_seconds_between: {
        Args: { _from: string; _to: string; _worker_id: string }
        Returns: number
      }
      work_seconds_for_day: {
        Args: { _day: string; _timezone: string; _worker_id: string }
        Returns: number
      }
      work_session_effective_end: {
        Args: {
          _session: Omit<
            Database["public"]["Tables"]["work_sessions"]["Row"],
            Database["public"]["Tables"]["work_sessions"]["ComputedFields"]
          >
        }
        Returns: string
      }
      work_session_last_activity_at: {
        Args: {
          _session: Omit<
            Database["public"]["Tables"]["work_sessions"]["Row"],
            Database["public"]["Tables"]["work_sessions"]["ComputedFields"]
          >
        }
        Returns: string
      }
      work_status: {
        Args: { _timezone: string }
        Returns: {
          idle_closed_at: string
          idle_deadline: string
          month_seconds: number
          running: boolean
          server_now: string
          session_started_at: string
          today_seconds: number
          worker_id: string
        }[]
      }
      worker_avatar_writable: { Args: { _name: string }; Returns: boolean }
      worker_balance: {
        Args: { _worker_id: string }
        Returns: {
          earned: number
          owed: number
          paid_out: number
          pending: number
        }[]
      }
      worker_document_object_access: {
        Args: { _name: string; _write: boolean }
        Returns: boolean
      }
      worker_documents_own: { Args: { _worker_id: string }; Returns: boolean }
      worker_grant: {
        Args: { _action: string; _section: string; _worker_id: string }
        Returns: boolean
      }
      worker_invite_bind: {
        Args: { _invite: string; _invitee: string; _owner: string }
        Returns: string
      }
      worker_invite_request_new: { Args: { _code: string }; Returns: string }
      worker_invite_respond: {
        Args: { _accept: boolean; _invite: string }
        Returns: string
      }
      worker_invite_respond_code: {
        Args: { _accept: boolean; _code: string }
        Returns: string
      }
      worker_month_stats: {
        Args: { _month_start: string; _timezone: string }
        Returns: {
          earned: number
          pending_amount: number
          pending_count: number
          tasks_done: number
          tasks_total: number
          work_seconds: number
          worker_id: string
        }[]
      }
      worker_permissions_derive: {
        Args: { _worker_id: string }
        Returns: undefined
      }
      worker_seats: {
        Args: { _owner: string }
        Returns: {
          declined: boolean
          own_plan: boolean
          pending_account: boolean
          status: Database["public"]["Enums"]["worker_status"]
          worker_id: string
        }[]
      }
      worker_sessions: {
        Args: { _before: string; _limit: number; _worker_id: string }
        Returns: {
          effective_end: string
          end_reason: Database["public"]["Enums"]["session_end_reason"]
          id: string
          running: boolean
          started_at: string
        }[]
      }
      worker_tasks_grants_from_sections: {
        Args: { _worker_id: string }
        Returns: undefined
      }
      workspace_over_limit: { Args: { _owner: string }; Returns: boolean }
      workspace_read_only: { Args: { _owner: string }; Returns: boolean }
    }
    Enums: {
      admin_audit_kind: "login" | "view" | "export" | "update"
      app_role: "owner" | "admin" | "user"
      app_section:
        | "dashboard"
        | "milestones"
        | "pipeline"
        | "contacts"
        | "cold_calling"
        | "calendar"
        | "finance"
        | "workers"
        | "jarvis"
      calendar_event_kind:
        | "meeting"
        | "call"
        | "reminder"
        | "other"
        | "task"
        | "deadline"
      contact_activity_type:
        | "call"
        | "email"
        | "meeting"
        | "note"
        | "move"
        | "sms"
        | "email_sent"
        | "other"
      contact_field_type:
        | "text"
        | "long_text"
        | "date"
        | "datetime"
        | "select"
        | "boolean"
      contact_source: "manual" | "generated" | "import" | "scheduler"
      crm_task_status: "open" | "done"
      earning_status: "pending" | "approved" | "paid"
      feature_request_status:
        | "new"
        | "planned"
        | "in_progress"
        | "done"
        | "declined"
      invoice_status:
        | "draft"
        | "open"
        | "sent"
        | "overdue"
        | "paid"
        | "cancelled"
        | "uncollectible"
      jarvis_role: "user" | "assistant"
      milestone_category: "work" | "personal"
      milestone_status: "active" | "completed" | "archived"
      recurring_frequency: "weekly" | "monthly" | "quarterly" | "yearly"
      reward_trigger:
        | "task_completed"
        | "meeting_booked"
        | "deal_won"
        | "hour_worked"
      session_end_reason: "pause" | "idle"
      subscription_status: "trialing" | "active" | "past_due" | "cancelled"
      task_status: "todo" | "in_progress" | "done"
      transaction_source:
        | "manual"
        | "recurring"
        | "deal_deposit"
        | "deal_invoice"
        | "invoice"
      transaction_type: "income" | "expense"
      worker_status: "invited" | "active" | "inactive"
    }
    CompositeTypes: {
      reward_wish: {
        worker_id: string | null
        rule_kind: string | null
        rule_id: string | null
        amount: number | null
        currency: string | null
        status: string | null
        occurred_at: string | null
        note: string | null
        cap: number | null
        subject_id: string | null
        once: boolean | null
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      admin_audit_kind: ["login", "view", "export", "update"],
      app_role: ["owner", "admin", "user"],
      app_section: [
        "dashboard",
        "milestones",
        "pipeline",
        "contacts",
        "cold_calling",
        "calendar",
        "finance",
        "workers",
        "jarvis",
      ],
      calendar_event_kind: [
        "meeting",
        "call",
        "reminder",
        "other",
        "task",
        "deadline",
      ],
      contact_activity_type: [
        "call",
        "email",
        "meeting",
        "note",
        "move",
        "sms",
        "email_sent",
        "other",
      ],
      contact_field_type: [
        "text",
        "long_text",
        "date",
        "datetime",
        "select",
        "boolean",
      ],
      contact_source: ["manual", "generated", "import", "scheduler"],
      crm_task_status: ["open", "done"],
      earning_status: ["pending", "approved", "paid"],
      feature_request_status: [
        "new",
        "planned",
        "in_progress",
        "done",
        "declined",
      ],
      invoice_status: [
        "draft",
        "open",
        "sent",
        "overdue",
        "paid",
        "cancelled",
        "uncollectible",
      ],
      jarvis_role: ["user", "assistant"],
      milestone_category: ["work", "personal"],
      milestone_status: ["active", "completed", "archived"],
      recurring_frequency: ["weekly", "monthly", "quarterly", "yearly"],
      reward_trigger: [
        "task_completed",
        "meeting_booked",
        "deal_won",
        "hour_worked",
      ],
      session_end_reason: ["pause", "idle"],
      subscription_status: ["trialing", "active", "past_due", "cancelled"],
      task_status: ["todo", "in_progress", "done"],
      transaction_source: [
        "manual",
        "recurring",
        "deal_deposit",
        "deal_invoice",
        "invoice",
      ],
      transaction_type: ["income", "expense"],
      worker_status: ["invited", "active", "inactive"],
    },
  },
} as const
