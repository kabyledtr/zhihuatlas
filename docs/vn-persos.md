# Personnages du « 实战演练 » — prompts pour GPT (génération d'image)

Une femme et un homme par marché (pays ou ville chinoise) : ce sont les clients assis **à droite** de la table, face à Liu (à gauche).
Leur prénom et leur couleur sont fixés dans `web/src/cast.ts` : leurs vêtements reprennent cette couleur.

## Comment faire

1. Fais-les **dans la même conversation que l'Anna chibi** : ChatGPT garde ainsi le même style. Si tu changes de conversation, envoie d'abord l'image d'Anna (`web/public/vn/de/f.webp`) en disant « same style as this character ».
2. Colle un prompt, au format **portrait 1024×1536, fond transparent**.
3. Vérifie :
   - une seule personne, en buste, coupée à la taille en bas de l'image ;
   - elle est tournée **vers la gauche** de l'image, car elle regarde Liu ;
   - le fond est **transparent** : pas de décor, pas de chaise, pas d'ombre au sol ;
   - aucun texte.
4. Enregistre sous `web/public/vn/<id>/f.webp` (femme) et `web/public/vn/<id>/m.webp` (homme). Un PNG convient aussi : donne-le à ton agent, il le convertira.
5. Si le fond n'est pas transparent, ajoute : « Transparent background PNG, remove everything around the character. » Si le personnage regarde à droite, ajoute : « Flip the pose: the character turns to the LEFT side of the image. »

**Style : chibi**, exactement comme l'Anna allemande : grosse tête (environ un tiers du buste visible), très grands yeux brillants, joues rondes, petites épaules, couleurs pastel douces. Si un personnage paraît trop réaliste, ajoute : « More chibi: bigger head, bigger eyes, rounder face, smaller shoulders, same style as Anna. »

Le site gère l'humeur des personnages avec les signes « ? », « ! » et « ♪ » au-dessus de leur tête. Une seule image par personnage suffit, avec une expression aimable et neutre.

## Partie commune (déjà incluse dans chaque prompt)

> Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo.

## À l'étranger

### `de` · Allemagne — Anna (f) · Lukas (m)

Fichier : `web/public/vn/de/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Anna, a German woman around 30 from Berlin, straight shoulder-length ash-blonde hair, light blue-grey eyes, a lilac knit sweater (#8a63c9) over a white collar, small silver earrings, practical and thoughtful look.
```

Fichier : `web/public/vn/de/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Lukas, a German man around 35 from Berlin, short light-brown hair, neat short beard, thin round glasses, an indigo blue overshirt (#5b63c9) over a plain grey t-shirt, calm and precise look.
```

### `fr` · France — Camille (f) · Louis (m)

Fichier : `web/public/vn/fr/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Camille, a French woman around 28 from Paris, dark-brown wavy bob with a light fringe, hazel eyes, a rose-pink blouse (#d76b8e) under a cream cardigan, a thin gold necklace, refined and attentive look.
```

Fichier : `web/public/vn/fr/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Louis, a French man around 32 from Paris, tousled dark-brown hair, light stubble, brown eyes, a plum-colored knit polo (#b65f9e) under a navy blazer, relaxed but discerning look.
```

### `us` · États-Unis — Emily (f) · Jake (m)

Fichier : `web/public/vn/us/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Emily, an American woman around 27 from New York, long golden-blonde hair in a loose ponytail, green eyes, light freckles, a coral hoodie (#e2735a) under a light denim jacket, energetic and direct look.
```

Fichier : `web/public/vn/us/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Jake, an African-American man around 30 from New York, short black hair with a clean fade, dark-brown eyes, a brick-red flannel shirt (#d0563f) open over a white t-shirt, easygoing and confident look.
```

### `gb` · Royaume-Uni — Olivia (f) · Oliver (m)

Fichier : `web/public/vn/gb/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Olivia, a British woman around 29 from London, auburn hair in a low bun with loose strands, blue eyes, a sky-blue turtleneck (#3f8fb4) under a camel trench coat, polite and slightly reserved look.
```

Fichier : `web/public/vn/gb/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Oliver, a British man around 34 from London, neatly combed dark-blond hair, grey eyes, clean-shaven, a steel-blue knit jumper (#3a6fae) over a white shirt collar, courteous and analytical look.
```

### `in` · Inde — Priya (f) · Arjun (m)

Fichier : `web/public/vn/in/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Priya, an Indian woman around 27 from Mumbai, long black hair in a side braid, dark-brown eyes, small gold stud earrings, a saffron kurta top (#e08a2e) with subtle teal embroidery, warm and sharp look.
```

Fichier : `web/public/vn/in/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: Arjun, an Indian man around 31 from Mumbai, short wavy black hair, trimmed beard, dark-brown eyes, a burnt-orange linen shirt (#c8692a) with rolled sleeves, friendly and business-minded look.
```

## En Chine (par ville)

Pour les décors de ces villes, voir `web/vn-prompts.md`. Les noms de lieux suivent la règle du site (中国香港, 中国澳门).

### `gz` · Canton (广州) — 陈晓琳 (f) · 黄志伟 (m)

Fichier : `web/public/vn/gz/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a young Chinese woman around 28 from Guangzhou, glossy black hair in a high ponytail, dark-brown eyes, a coral-red shirt dress collar (#e0606e) under a light beige cardigan, cheerful and practical look.
```

Fichier : `web/public/vn/gz/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 33 from Guangzhou, short neat black hair, dark-brown eyes, a crimson polo shirt (#c94a57), a slim silver watch hint at the edge, friendly and shrewd look.
```

### `sz` · Shenzhen (深圳) — 林思雨 (f) · 张子豪 (m)

Fichier : `web/public/vn/sz/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a young Chinese woman around 26 from Shenzhen, straight black bob with a side part, dark eyes, small white wireless earbuds, a teal zip-up tech jacket (#2fa3a3) over a white top, smart and fast-thinking look.
```

Fichier : `web/public/vn/sz/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 29 from Shenzhen, short black undercut hair, black thin-frame glasses, a dark teal hoodie (#2b8597), curious and tech-savvy look.
```

### `hk` · Hong Kong, China (中国香港) — 何嘉欣 (f) · 梁家明 (m)

Fichier : `web/public/vn/hk/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 30 from Hong Kong, China, sleek black hair in a low chignon, dark eyes, a raspberry-pink silk blouse (#d4577a) under a charcoal blazer, polished and efficient look.
```

Fichier : `web/public/vn/hk/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 36 from Hong Kong, China, side-parted black hair, clean-shaven, a deep rose shirt (#b5476c) with a navy tie, sharp and professional look.
```

### `mo` · Macao, China (中国澳门) — 欧咏琪 (f) · 冯俊杰 (m)

Fichier : `web/public/vn/mo/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 29 from Macao, China, wavy dark-brown shoulder-length hair, dark eyes, a jade-green blouse (#2f9e78) with a small pearl necklace, graceful and warm look.
```

Fichier : `web/public/vn/mo/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 32 from Macao, China, short wavy black hair, light stubble, a green linen shirt (#2a8566) open at the collar, relaxed and observant look.
```

### `dg` · Dongguan (东莞) — 叶敏 (f) · 钟浩 (m)

Fichier : `web/public/vn/dg/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 31 from Dongguan, black hair in a neat low ponytail, dark eyes, a cornflower-blue work shirt (#4f8fd6) with rolled sleeves, hands-on factory-manager look, practical and direct.
```

Fichier : `web/public/vn/dg/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 38 from Dongguan, short black crew cut, dark eyes, a royal-blue polo shirt (#3f74c0) with a small embroidered logo-free patch, down-to-earth and careful look.
```

### `fs` · Foshan (佛山) — 梁雅婷 (f) · 何锦华 (m)

Fichier : `web/public/vn/fs/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 27 from Foshan, long black hair with soft curls, dark eyes, an apricot-orange knit top (#e08840), warm and friendly look.
```

Fichier : `web/public/vn/fs/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 40 from Foshan, short black hair with a few grey strands, dark eyes, a burnt-orange casual jacket (#c56f2e) over a white t-shirt, experienced and calm look.
```

### `bj` · Pékin (北京) — 王雪 (f) · 刘洋 (m)

Fichier : `web/public/vn/bj/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 30 from Beijing, straight black hair with blunt bangs, dark eyes, a red wool coat collar (#c9474f) over a cream turtleneck, confident and straightforward look.
```

Fichier : `web/public/vn/bj/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 34 from Beijing, short black hair, black rectangular glasses, a dark red sweater (#a83a43) over a white shirt collar, thoughtful and articulate look.
```

### `sh` · Shanghai (上海) — 周佳怡 (f) · 陆子轩 (m)

Fichier : `web/public/vn/sh/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 28 from Shanghai, glossy dark-brown long hair with soft waves, dark eyes, a lavender-violet blouse (#7b68d0) under a light grey blazer, stylish and discerning look.
```

Fichier : `web/public/vn/sh/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 31 from Shanghai, neatly styled black hair, clean-shaven, a violet knit polo (#5f58b8) under a navy jacket, refined and analytical look.
```

### `hz` · Hangzhou (杭州) — 沈清 (f) · 吴越 (m)

Fichier : `web/public/vn/hz/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 27 from Hangzhou, black hair in a loose half-up style, dark eyes, a sea-green linen shirt (#3a9e8c), calm and elegant look like a tea-house regular.
```

Fichier : `web/public/vn/hz/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 30 from Hangzhou, short black hair, dark eyes, a dark green zip-up jacket (#2e8273) over a white t-shirt, e-commerce entrepreneur look, quick and friendly.
```

### `cd` · Chengdu (成都) — 杨蓉 (f) · 李川 (m)

Fichier : `web/public/vn/cd/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 26 from Chengdu, black hair in two low buns, dark eyes, a tomato-orange cropped jacket (#e06b4a) over a white top, lively and humorous look.
```

Fichier : `web/public/vn/cd/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 32 from Chengdu, short messy black hair, dark eyes, a rust-red casual shirt (#c4553a), relaxed and easygoing look.
```

### `wh` · Wuhan (武汉) — 胡晓 (f) · 万磊 (m)

Fichier : `web/public/vn/wh/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 29 from Wuhan, short black pixie-cut hair, dark eyes, a sky-blue denim shirt (#4a8fc9), energetic and frank look.
```

Fichier : `web/public/vn/wh/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 35 from Wuhan, short black hair, light stubble, a steel-blue windbreaker (#3c77b0) over a grey t-shirt, direct and hard-working look.
```

### `xa` · Xi'an (西安) — 秦玥 (f) · 赵锐 (m)

Fichier : `web/public/vn/xa/f.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese woman around 28 from Xi'an, long straight black hair with a simple hairpin, dark eyes, a caramel-brown knit top (#b8783a), gentle and cultured look.
```

Fichier : `web/public/vn/xa/m.webp`

```text
Cute anime CHIBI character sprite, EXACTLY the same style as the German girl Anna (lilac sweater) made earlier in this conversation: big head (about one third of the visible body), very large glossy expressive eyes with soft highlights, tiny nose, round soft cheeks with a light blush, small shoulders, gentle warm pastel cel shading, clean thin brown lineart, kind and youthful look. One single adult person, seated, upper body only from the head down to the waist (the image is cut at the waist, hands lowered and out of frame), three-quarter view turned toward the LEFT side of the image as if talking to someone sitting across a table on the left. Friendly, neutral, slightly curious expression, small soft smile, mouth closed. Soft warm lighting from the left. Portrait 1024x1536, the head near the top with a little space above it, the body filling the width moderately. TRANSPARENT BACKGROUND (PNG with alpha), no chair, no table, no background, no floor shadow, no text, no logo. Character: a Chinese man around 33 from Xi'an, short black hair, dark eyes, a brown suede-look jacket (#9c6230) over a cream sweater, steady and traditional look.
```
