// App tables are defined in Feature 3 (Data model).
// Rule from Spec 0001: every table in the `public` schema must call `.enableRLS()`
// with no policies (deny by default on Supabase PostgREST).
export {};
