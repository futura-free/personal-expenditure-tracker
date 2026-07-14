export interface Database {
  public: {
    Tables: {
      expenses: {
        Row: {
          amount_cents: number;
          category: string;
          created_at: string;
          expense_date: string;
          id: string;
          note: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          amount_cents: number;
          category: string;
          created_at?: string;
          expense_date: string;
          id?: string;
          note?: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          amount_cents?: number;
          category?: string;
          created_at?: string;
          expense_date?: string;
          id?: string;
          note?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
