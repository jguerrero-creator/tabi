import type { Database } from './database.types'

export type Reservation = Database['public']['Tables']['reservations']['Row']
export type NewReservation = Database['public']['Tables']['reservations']['Insert']
export type ReservationUpdate = Database['public']['Tables']['reservations']['Update']
export type ReservationType = Database['public']['Enums']['reservation_type']
export type ReservationStatus = Database['public']['Enums']['reservation_status']
export type TransportSubtype = Database['public']['Enums']['transport_subtype']
export type TransportMode = Database['public']['Enums']['transport_mode']
export type StaySubtype = Database['public']['Enums']['stay_subtype']
export type ActivitySubtype = Database['public']['Enums']['activity_subtype']
export type MealSubtype = Database['public']['Enums']['meal_subtype']
export type PriceBasis = Database['public']['Enums']['price_basis']
