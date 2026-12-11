import { createClient } from '@supabase/supabase-js'

let tab = sessionStorage.getItem('tab')
if (!tab) sessionStorage.setItem('tab', tab = String(Math.random()).slice(2))

export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY, {
  auth: { storage: sessionStorage, storageKey: 'farmraise-' + tab },
})
export const le = n => 'Le ' + Number(n || 0).toLocaleString()
export const run = async q => { const { error } = await q; if (error) alert(error.message); return !error }
export const values = e => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)) }

