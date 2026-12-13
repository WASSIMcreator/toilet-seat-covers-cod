import path from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import orderHandler from "./api/order";

function buildMetaPixelSnippet(pixelId: string): string {
  const clean = pixelId.trim();
  if (!/^\d+$/.test(clean)) {
    return "<!-- Meta Pixel disabled: set NEXT_PUBLIC_META_PIXEL_ID in .env -->";
  }

  return `<script>
      try {
        if (!/[?&]test=1\\b/i.test(window.location.search || '')) {
          !function(f,b,e,v,n,t,s)
          {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
          n.callMethod.apply(n,arguments):n.queue.push(arguments)};
          if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
          n.queue=[];t=b.createElement(e);t.async=!0;
          t.src=v;s=b.getElementsByTagName(e)[0];
          s.parentNode.insertBefore(t,s)}(window, document,'script',
          'https://connect.facebook.net/en_US/fbevents.js');
          fbq('init', '${clean}');
          fbq('track', 'PageView');
          fbq('track', 'ViewContent', {
            content_name: 'Housses Jetables Toilette',
            content_ids: ['housses-jetables'],
            content_type: 'product',
            value: 139,
            currency: 'MAD'
          });
        }
      } catch (e) {}
    </script>`;
}

function localApiOrderPlugin(): Plugin {
  const attachMiddleware = (middlewares: {
    use: (
      path: string,
      handler: (
        req: import("node:http").IncomingMessage,
        res: import("node:http").ServerResponse,
        next: () => void
      ) => void
    ) => void;
  }) => {
    middlewares.use("/api/order", (req, res) => {
      void orderHandler(req, res);
    });
  };

  return {
    name: "local-api-order-middleware",
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig(({ mode }) => {
  // Load non-public server secrets into process.env for local /api/order dev/preview
  const allEnv = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(allEnv)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  const metaPixelId =
    process.env.NEXT_PUBLIC_META_PIXEL_ID ||
    allEnv.NEXT_PUBLIC_META_PIXEL_ID ||
    "1521469313162842";

  return {
    base: "./",
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    plugins: [
      react(),
      localApiOrderPlugin(),
      {
        name: "inject-meta-pixel",
        transformIndexHtml(html) {
          return html.replace(
            "<!-- META_PIXEL_PLACEHOLDER -->",
            buildMetaPixelSnippet(metaPixelId)
          );
        },
      },
    ],
  };
});
