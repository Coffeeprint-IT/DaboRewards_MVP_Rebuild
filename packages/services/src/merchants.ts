import { supabase } from './supabase';

export interface Merchant {
  id:          string;
  name:        string;
  description: string | null;
  logo_url:    string | null;
  address:     string | null;
  phone:       string | null;
  website:     string | null;
  is_active:   boolean;
}

/** List active merchants. */
export async function listMerchants(): Promise<Merchant[]> {
  const { data, error } = await supabase
    .from('merchants')
    .select('id, name, description, logo_url, address, phone, website, is_active')
    .eq('is_active', true)
    .order('name');

  if (error) throw error;
  return (data ?? []) as Merchant[];
}

/** Get a single merchant by ID. */
export async function getMerchant(merchantId: string): Promise<Merchant | null> {
  const { data, error } = await supabase
    .from('merchants')
    .select('id, name, description, logo_url, address, phone, website, is_active')
    .eq('id', merchantId)
    .single();

  if (error) return null;
  return data as Merchant;
}

export interface ScanLocation {
  id:               string;
  merchant_id:      string;
  name:             string;
  address:          string;
  city:             string;
  state:            string | null;
  country:          string;
  latitude:         number | null;
  longitude:        number | null;
  phone:            string | null;
  operating_hours:  string | null;
}

export interface MerchantWithOutlets extends Merchant {
  outlets: ScanLocation[];
}

/** Get a merchant with all its scan locations (outlets). */
export async function getMerchantWithOutlets(merchantId: string): Promise<MerchantWithOutlets | null> {
  const [merchantRes, outletsRes] = await Promise.all([
    supabase
      .from('merchants')
      .select('id, name, description, logo_url, address, phone, website, is_active')
      .eq('id', merchantId)
      .single(),
    supabase
      .from('scan_locations')
      .select('id, merchant_id, name, address, city, state, country, latitude, longitude, phone, operating_hours')
      .eq('merchant_id', merchantId)
      .order('name'),
  ]);

  if (merchantRes.error || !merchantRes.data) return null;
  return {
    ...(merchantRes.data as Merchant),
    outlets: (outletsRes.data ?? []) as ScanLocation[],
  };
}
