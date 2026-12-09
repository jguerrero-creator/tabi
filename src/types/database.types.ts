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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      api_call_quotas: {
        Row: {
          count: number
          day: string
          endpoint: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          day?: string
          endpoint: string
          user_id: string
        }
        Update: {
          count?: number
          day?: string
          endpoint?: string
          user_id?: string
        }
        Relationships: []
      }
      budget_categories: {
        Row: {
          amount: number
          created_at: string
          id: string
          label: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          label: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          label?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_categories_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_items: {
        Row: {
          address: string | null
          created_at: string
          id: string
          lat: number | null
          lng: number | null
          name: string
          place_category: string | null
          place_google_id: string | null
          place_photo_ref: string | null
          place_rating: number | null
          place_user_ratings_total: number | null
          position: number
          reservation_id: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          place_category?: string | null
          place_google_id?: string | null
          place_photo_ref?: string | null
          place_rating?: number | null
          place_user_ratings_total?: number | null
          position?: number
          reservation_id: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          place_category?: string | null
          place_google_id?: string | null
          place_photo_ref?: string | null
          place_rating?: number | null
          place_user_ratings_total?: number | null
          position?: number
          reservation_id?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_items_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      packing_item_checks: {
        Row: {
          created_at: string
          item_id: string
          traveler_id: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          item_id: string
          traveler_id: string
          trip_id: string
        }
        Update: {
          created_at?: string
          item_id?: string
          traveler_id?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "packing_item_checks_item_fkey"
            columns: ["trip_id", "item_id"]
            isOneToOne: false
            referencedRelation: "packing_items"
            referencedColumns: ["trip_id", "id"]
          },
          {
            foreignKeyName: "packing_item_checks_traveler_fkey"
            columns: ["trip_id", "traveler_id"]
            isOneToOne: false
            referencedRelation: "trip_travelers"
            referencedColumns: ["trip_id", "id"]
          },
        ]
      }
      packing_items: {
        Row: {
          created_at: string
          id: string
          label: string
          note: string | null
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          note?: string | null
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          note?: string | null
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "packing_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_reservation_imports: {
        Row: {
          created_at: string
          extracted: NonNullable<Json>
          id: string
          outcome: string | null
          received_at: string
          reviewed_at: string | null
          sender_email: string
          subject: string | null
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extracted: NonNullable<Json>
          id?: string
          outcome?: string | null
          received_at?: string
          reviewed_at?: string | null
          sender_email: string
          subject?: string | null
          trip_id: string
        }
        Update: {
          created_at?: string
          extracted?: NonNullable<Json>
          id?: string
          outcome?: string | null
          received_at?: string
          reviewed_at?: string | null
          sender_email?: string
          subject?: string | null
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_reservation_imports_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          plan: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          plan?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          plan?: string
          updated_at?: string
        }
        Relationships: []
      }
      reminders: {
        Row: {
          created_at: string
          date: string
          id: string
          title: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          id?: string
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      reservations: {
        Row: {
          activity_subtype:
            | Database["public"]["Enums"]["activity_subtype"]
            | null
          book_by_date: string | null
          checklist_item_count: number
          confirmation_number: string | null
          created_at: string
          end_address: string | null
          end_at: string | null
          end_city: string | null
          end_lat: number | null
          end_lng: number | null
          end_place_name: string | null
          end_time_is_default: boolean
          end_timezone: string | null
          id: string
          meal_subtype: Database["public"]["Enums"]["meal_subtype"] | null
          name: string
          note: string | null
          paid_at: string | null
          place_category: string | null
          place_google_id: string | null
          place_opening_hours: Json | null
          place_photo_ref: string | null
          place_rating: number | null
          place_user_ratings_total: number | null
          price_amount: number | null
          price_basis: Database["public"]["Enums"]["price_basis"] | null
          price_currency: string | null
          start_address: string | null
          start_at: string | null
          start_city: string | null
          start_lat: number | null
          start_lng: number | null
          start_place_name: string | null
          start_time_is_default: boolean
          start_timezone: string | null
          status: Database["public"]["Enums"]["reservation_status"]
          stay_check_in_deadline: string | null
          stay_parking_included: boolean | null
          stay_subtype: Database["public"]["Enums"]["stay_subtype"] | null
          transport_mode: Database["public"]["Enums"]["transport_mode"] | null
          transport_subtype:
            | Database["public"]["Enums"]["transport_subtype"]
            | null
          trip_id: string
          type: Database["public"]["Enums"]["reservation_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity_subtype?:
            | Database["public"]["Enums"]["activity_subtype"]
            | null
          book_by_date?: string | null
          checklist_item_count?: number
          confirmation_number?: string | null
          created_at?: string
          end_address?: string | null
          end_at?: string | null
          end_city?: string | null
          end_lat?: number | null
          end_lng?: number | null
          end_place_name?: string | null
          end_time_is_default?: boolean
          end_timezone?: string | null
          id?: string
          meal_subtype?: Database["public"]["Enums"]["meal_subtype"] | null
          name: string
          note?: string | null
          paid_at?: string | null
          place_category?: string | null
          place_google_id?: string | null
          place_opening_hours?: Json | null
          place_photo_ref?: string | null
          place_rating?: number | null
          place_user_ratings_total?: number | null
          price_amount?: number | null
          price_basis?: Database["public"]["Enums"]["price_basis"] | null
          price_currency?: string | null
          start_address?: string | null
          start_at?: string | null
          start_city?: string | null
          start_lat?: number | null
          start_lng?: number | null
          start_place_name?: string | null
          start_time_is_default?: boolean
          start_timezone?: string | null
          status?: Database["public"]["Enums"]["reservation_status"]
          stay_check_in_deadline?: string | null
          stay_parking_included?: boolean | null
          stay_subtype?: Database["public"]["Enums"]["stay_subtype"] | null
          transport_mode?: Database["public"]["Enums"]["transport_mode"] | null
          transport_subtype?:
            | Database["public"]["Enums"]["transport_subtype"]
            | null
          trip_id: string
          type: Database["public"]["Enums"]["reservation_type"]
          updated_at?: string
        }
        Update: {
          activity_subtype?:
            | Database["public"]["Enums"]["activity_subtype"]
            | null
          book_by_date?: string | null
          checklist_item_count?: number
          confirmation_number?: string | null
          created_at?: string
          end_address?: string | null
          end_at?: string | null
          end_city?: string | null
          end_lat?: number | null
          end_lng?: number | null
          end_place_name?: string | null
          end_time_is_default?: boolean
          end_timezone?: string | null
          id?: string
          meal_subtype?: Database["public"]["Enums"]["meal_subtype"] | null
          name?: string
          note?: string | null
          paid_at?: string | null
          place_category?: string | null
          place_google_id?: string | null
          place_opening_hours?: Json | null
          place_photo_ref?: string | null
          place_rating?: number | null
          place_user_ratings_total?: number | null
          price_amount?: number | null
          price_basis?: Database["public"]["Enums"]["price_basis"] | null
          price_currency?: string | null
          start_address?: string | null
          start_at?: string | null
          start_city?: string | null
          start_lat?: number | null
          start_lng?: number | null
          start_place_name?: string | null
          start_time_is_default?: boolean
          start_timezone?: string | null
          status?: Database["public"]["Enums"]["reservation_status"]
          stay_check_in_deadline?: string | null
          stay_parking_included?: boolean | null
          stay_subtype?: Database["public"]["Enums"]["stay_subtype"] | null
          transport_mode?: Database["public"]["Enums"]["transport_mode"] | null
          transport_subtype?:
            | Database["public"]["Enums"]["transport_subtype"]
            | null
          trip_id?: string
          type?: Database["public"]["Enums"]["reservation_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservations_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      souvenir_items: {
        Row: {
          amount: number | null
          created_at: string
          id: string
          is_checked: boolean
          label: string
          recipient: string | null
          traveler_id: string | null
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          id?: string
          is_checked?: boolean
          label: string
          recipient?: string | null
          traveler_id?: string | null
          trip_id: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          id?: string
          is_checked?: boolean
          label?: string
          recipient?: string | null
          traveler_id?: string | null
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "souvenir_items_traveler_fkey"
            columns: ["trip_id", "traveler_id"]
            isOneToOne: false
            referencedRelation: "trip_travelers"
            referencedColumns: ["trip_id", "id"]
          },
          {
            foreignKeyName: "souvenir_items_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_api_call_quotas: {
        Row: {
          count: number
          day: string
          endpoint: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          day?: string
          endpoint: string
          trip_id: string
        }
        Update: {
          count?: number
          day?: string
          endpoint?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_api_call_quotas_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_day_locations: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          date: string
          id: string
          lat: number
          lng: number
          place_name: string
          timezone: string | null
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          date: string
          id?: string
          lat: number
          lng: number
          place_name: string
          timezone?: string | null
          trip_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          date?: string
          id?: string
          lat?: number
          lng?: number
          place_name?: string
          timezone?: string | null
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_day_locations_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_day_notes: {
        Row: {
          created_at: string
          date: string
          id: string
          note: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          id?: string
          note: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          note?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_day_notes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_invitations: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          max_uses: number
          revoked_at: string | null
          role: string
          token_hash: string
          trip_id: string
          use_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at: string
          id?: string
          max_uses?: number
          revoked_at?: string | null
          role: string
          token_hash: string
          trip_id: string
          use_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          max_uses?: number
          revoked_at?: string | null
          role?: string
          token_hash?: string
          trip_id?: string
          use_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "trip_invitations_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_leg_travel_modes: {
        Row: {
          computed_at: string | null
          created_at: string
          dismissed_at: string | null
          distance_meters: number | null
          duration_seconds: number | null
          from_reservation_id: string
          has_direct_transfer: boolean | null
          id: string
          mode: Database["public"]["Enums"]["travel_mode"]
          to_reservation_id: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string | null
          created_at?: string
          dismissed_at?: string | null
          distance_meters?: number | null
          duration_seconds?: number | null
          from_reservation_id: string
          has_direct_transfer?: boolean | null
          id?: string
          mode: Database["public"]["Enums"]["travel_mode"]
          to_reservation_id: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          computed_at?: string | null
          created_at?: string
          dismissed_at?: string | null
          distance_meters?: number | null
          duration_seconds?: number | null
          from_reservation_id?: string
          has_direct_transfer?: boolean | null
          id?: string
          mode?: Database["public"]["Enums"]["travel_mode"]
          to_reservation_id?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_leg_travel_modes_from_reservation_id_fkey"
            columns: ["from_reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_leg_travel_modes_to_reservation_id_fkey"
            columns: ["to_reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_leg_travel_modes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_members: {
        Row: {
          created_at: string
          role: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role: string
          trip_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_members_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_travelers: {
        Row: {
          created_at: string
          id: string
          is_system: boolean
          name: string
          position: number
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_system?: boolean
          name: string
          position?: number
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_system?: boolean
          name?: string
          position?: number
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_travelers_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          created_at: string
          currency: string
          day_end_time: string
          day_start_time: string
          destinations: string[]
          end_date: string | null
          id: string
          inbound_email_local_part: string | null
          name: string
          note: string | null
          organizer_id: string
          start_date: string | null
          traveler_count: number
          trip_type: Database["public"]["Enums"]["trip_type"] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency: string
          day_end_time?: string
          day_start_time?: string
          destinations?: string[]
          end_date?: string | null
          id?: string
          inbound_email_local_part?: string | null
          name: string
          note?: string | null
          organizer_id: string
          start_date?: string | null
          traveler_count?: number
          trip_type?: Database["public"]["Enums"]["trip_type"] | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          day_end_time?: string
          day_start_time?: string
          destinations?: string[]
          end_date?: string | null
          id?: string
          inbound_email_local_part?: string | null
          name?: string
          note?: string | null
          organizer_id?: string
          start_date?: string | null
          traveler_count?: number
          trip_type?: Database["public"]["Enums"]["trip_type"] | null
          updated_at?: string
        }
        Relationships: []
      }
      vehicle_rental_legs: {
        Row: {
          arrival_address: string | null
          arrival_at: string
          arrival_lat: number
          arrival_lng: number
          arrival_place_name: string
          arrival_timezone: string | null
          created_at: string
          date: string
          departure_address: string | null
          departure_at: string
          departure_lat: number
          departure_lng: number
          departure_place_name: string
          departure_timezone: string | null
          id: string
          reservation_id: string
          trip_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arrival_address?: string | null
          arrival_at: string
          arrival_lat: number
          arrival_lng: number
          arrival_place_name: string
          arrival_timezone?: string | null
          created_at?: string
          date: string
          departure_address?: string | null
          departure_at: string
          departure_lat: number
          departure_lng: number
          departure_place_name: string
          departure_timezone?: string | null
          id?: string
          reservation_id: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          arrival_address?: string | null
          arrival_at?: string
          arrival_lat?: number
          arrival_lng?: number
          arrival_place_name?: string
          arrival_timezone?: string | null
          created_at?: string
          date?: string
          departure_address?: string | null
          departure_at?: string
          departure_lat?: number
          departure_lng?: number
          departure_place_name?: string
          departure_timezone?: string | null
          id?: string
          reservation_id?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_rental_legs_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_rental_legs_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_trip_invitation: {
        Args: { p_token: string }
        Returns: {
          created_at: string
          role: string
          trip_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "trip_members"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      can_access_trip: {
        Args: { p_min_role: string; p_trip_id: string }
        Returns: boolean
      }
      create_trip_invitation: {
        Args: {
          p_expires_in?: string
          p_max_uses?: number
          p_role: string
          p_trip_id: string
        }
        Returns: string
      }
      increment_api_call_counter: {
        Args: { p_endpoint: string }
        Returns: number
      }
      increment_trip_api_call_counter: {
        Args: { p_endpoint: string; p_trip_id: string }
        Returns: number
      }
    }
    Enums: {
      activity_subtype: "place" | "checklist"
      meal_subtype: "place" | "checklist"
      price_basis: "per_person" | "group"
      reservation_status: "booked" | "to_book" | "decide_later"
      reservation_type: "stay" | "transport" | "activity" | "meal"
      stay_subtype: "hotel" | "camping" | "airbnb" | "ryokan" | "other"
      transport_mode: "flight" | "train" | "bus" | "ferry" | "car" | "other"
      transport_subtype: "point_to_point" | "at_disposal"
      travel_mode: "DRIVE" | "WALK" | "BICYCLE" | "TRANSIT" | "TRAIN"
      trip_type: "city_trip" | "road_trip" | "multi_destination" | "other"
    }
    CompositeTypes: {
      [_ in never]: never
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
  public: {
    Enums: {
      activity_subtype: ["place", "checklist"],
      meal_subtype: ["place", "checklist"],
      price_basis: ["per_person", "group"],
      reservation_status: ["booked", "to_book", "decide_later"],
      reservation_type: ["stay", "transport", "activity", "meal"],
      stay_subtype: ["hotel", "camping", "airbnb", "ryokan", "other"],
      transport_mode: ["flight", "train", "bus", "ferry", "car", "other"],
      transport_subtype: ["point_to_point", "at_disposal"],
      travel_mode: ["DRIVE", "WALK", "BICYCLE", "TRANSIT", "TRAIN"],
      trip_type: ["city_trip", "road_trip", "multi_destination", "other"],
    },
  },
} as const
