/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STATIC_OFFLINE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
