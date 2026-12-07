import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// En dev, Vite renvoie les appels d'API vers le serveur Express (server/, port 3000).
const apiTarget = process.env.API_URL ?? 'http://localhost:3000'

export default defineConfig({
  // le bouton FR de l'équipe ne passe plus par Claude (dev-translate.ts n'est plus branché) : Chrome traduit
  server: {
    proxy: {
      '/api': apiTarget,
      '/health': apiTarget,
    },
  },
  build: {
    rollupOptions: {
      // pages : l'accueil, le profil de l'entreprise, la vérification de la fiche (review), la carte des marchés (map), le studio du cours (studio)
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        profile: fileURLToPath(new URL('./profile.html', import.meta.url)),
        review: fileURLToPath(new URL('./review.html', import.meta.url)),
        map: fileURLToPath(new URL('./map.html', import.meta.url)),
        studio: fileURLToPath(new URL('./studio.html', import.meta.url)),
        ideas: fileURLToPath(new URL('./ideas.html', import.meta.url)),
        zhihu: fileURLToPath(new URL('./zhihu.html', import.meta.url)),
        // l'entrée du jury : /jury?code=… (lien direct à envoyer aux juges), ou /jury pour taper le code
        jury: fileURLToPath(new URL('./jury.html', import.meta.url)),
        // le rapport technique et le banc d'essai (server/bench/build-site.ts écrit public/bench/summary.json)
        bench: fileURLToPath(new URL('./bench.html', import.meta.url)),
        // la version grand public du rapport : /engine (engine-page.ts, mêmes chiffres que /bench.html)
        enginePage: fileURLToPath(new URL('./engine.html', import.meta.url)),
        // 用户协议 et 隐私政策 (legal.ts), liés en bas de l'accueil, de /jury et de /engine
        // /demo : l'accueil avec le lecteur de la vidéo de démo déjà ouvert (lien à partager), voir main.ts
        demo: fileURLToPath(new URL('./demo.html', import.meta.url)),
        terms: fileURLToPath(new URL('./terms.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./privacy.html', import.meta.url)),
        // 我的空间 (/me) : le tableau de bord d'une personne connectée ; /login : se connecter avec Zhihu
        me: fileURLToPath(new URL('./me.html', import.meta.url)),
        login: fileURLToPath(new URL('./login.html', import.meta.url)),
      },
    },
  },
})
