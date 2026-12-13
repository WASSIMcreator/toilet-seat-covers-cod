/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly NEXT_PUBLIC_META_PIXEL_ID?: string;
  readonly NEXT_PUBLIC_WHATSAPP_NUMBER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
