<template>
  <div class="site" :class="{ ready }">
    <header class="nav">
      <a class="brand" href="#top">
        <span class="mono">YF</span>
        <span class="brand-text">
          <b>{{ data.brand || '御风设计' }}</b>
          <em>{{ data.company || '御风设计文化传播有限公司' }}</em>
        </span>
      </a>
      <nav class="links">
        <a href="#services">服务</a>
        <a href="#works">案例</a>
        <a href="#process">流程</a>
        <a href="#faq" v-if="data.site?.show_faq">问答</a>
        <a href="#contact">联系</a>
        <a href="/portal">客户登录</a>
      </nav>
      <a class="nav-cta" href="#contact">预约咨询</a>
    </header>

    <main id="top">
      <section class="hero">
        <div class="hero-inner">
          <div class="eyebrow reveal">YUFENG DESIGN CULTURE COMMUNICATION CO., LTD.</div>
          <h1 class="reveal d1">
            以设计<span class="gold">，</span><br />
            御风而行<span class="gold">。</span>
          </h1>
          <p class="lead reveal d2">{{ data.site?.intro }}</p>
          <div class="hero-actions reveal d3">
            <a class="btn btn-solid" href="#contact">开始一个项目</a>
            <a class="btn btn-ghost" href="#works">查看案例</a>
          </div>
          <div class="hero-meta reveal d4">
            <div><b>{{ data.services?.length || 26 }}</b><span>项服务</span></div>
            <div><b>48h</b><span>交付后小修</span></div>
            <div><b>100%</b><span>源文件交付</span></div>
            <div><b>多平台</b><span>尺寸与语言适配</span></div>
          </div>
        </div>
        <div class="hero-side">EST. 2019 — 杭州 / 上海</div>
      </section>

      <div class="ticker" aria-hidden="true">
        <div class="ticker-track">
          <span>BRAND IDENTITY</span><i>◆</i><span>E-COMMERCE VISUAL</span><i>◆</i><span>PACKAGING</span><i>◆</i>
          <span>MOTION & H5</span><i>◆</i><span>DATA & REPORT</span><i>◆</i><span>MULTI-PLATFORM</span><i>◆</i>
          <span>BRAND IDENTITY</span><i>◆</i><span>E-COMMERCE VISUAL</span><i>◆</i><span>PACKAGING</span><i>◆</i>
          <span>MOTION & H5</span><i>◆</i><span>DATA & REPORT</span><i>◆</i><span>MULTI-PLATFORM</span><i>◆</i>
        </div>
      </div>

      <section id="services" class="section">
        <div class="section-head reveal">
          <div class="eyebrow">01 — SERVICES</div>
          <h2>服务，按需组合</h2>
          <p>26 项标准服务，也可按项目定制。价格随后台实时同步，最终以评估报价为准。<a href="/services" style="color:#8a6d3b;white-space:nowrap">查看服务详情 →</a></p>
        </div>
        <ul class="service-list">
          <li v-for="(s, i) in data.services" :key="s.code" class="service reveal" :style="{ transitionDelay: `${Math.min(i, 8) * 40}ms` }">
            <span class="num">{{ String(i + 1).padStart(2, '0') }}</span>
            <span class="name">{{ s.name }}</span>
            <span class="cat">{{ categoryLabel(s.category) }}</span>
            <span class="price" v-if="s.price_from != null">¥{{ s.price_from }} 起</span>
            <span class="price muted" v-else>按需报价</span>
            <span class="arrow">→</span>
          </li>
        </ul>
      </section>

      <section id="works" class="section works">
        <div class="section-head reveal">
          <div class="eyebrow">02 — SELECTED WORKS</div>
          <h2>被看见的作品</h2>
          <p>以下为示意构图与抽象样稿，非客户实际项目（保密合规）。</p>
        </div>
        <div class="work-grid">
          <article v-for="(c, i) in data.cases" :key="c.id" class="work reveal" :style="{ transitionDelay: `${(i % 4) * 60}ms` }">
            <div class="work-cover" :style="c.image ? {} : coverStyle(c)">
              <img v-if="c.image" class="work-img" :src="'/cases/' + c.image" :alt="c.title" loading="lazy" />
              <span class="work-index">{{ String(i + 1).padStart(2, '0') }}</span>
              <span class="work-cat">{{ c.category }}</span>
            </div>
            <div class="work-info">
              <h3>{{ c.title }}</h3>
              <div class="work-meta">{{ c.industry }}<span v-if="c.year"> · {{ c.year }}</span> · 示意</div>
              <p>{{ c.summary }}</p>
              <div class="work-tags">
                <span v-for="(t, k) in (c.tags || '').split(',')" :key="k">{{ t }}</span>
              </div>
            </div>
          </article>
        </div>
      </section>

      <section class="section gallery">
        <div class="section-head reveal">
          <div class="eyebrow">02.5 — CRAFT</div>
          <h2>样稿与工艺</h2>
          <p>抽象示意样稿：电商视觉、菜单版式、三维渲染与包装应用。</p>
        </div>
        <div class="gallery-grid">
          <figure v-for="(g, i) in gallery" :key="g.img" class="gallery-item reveal" :style="{ transitionDelay: `${(i % 4) * 60}ms` }">
            <img :src="'/cases/' + g.img" :alt="g.caption" loading="lazy" />
            <figcaption>{{ g.caption }}</figcaption>
          </figure>
        </div>
      </section>

      <section id="process" class="section process">
        <div class="section-head reveal">
          <div class="eyebrow">03 — PROCESS</div>
          <h2>四步，把想法落地</h2>
        </div>
        <div class="process-grid">
          <div v-for="(p, i) in process" :key="i" class="step reveal" :style="{ transitionDelay: `${i * 80}ms` }">
            <span class="step-num">{{ String(i + 1).padStart(2, '0') }}</span>
            <h3>{{ p.title }}</h3>
            <p>{{ p.desc }}</p>
          </div>
        </div>
        <div class="process-note reveal">结单后 48 小时免费小修 · 源文件随单交付 · 全流程状态可在后台追溯</div>
      </section>

      <section id="faq" class="section faq" v-if="data.site?.show_faq && data.faqs?.length">
        <div class="section-head reveal">
          <div class="eyebrow">04 — FAQ</div>
          <h2>常被问到</h2>
        </div>
        <div class="faq-list">
          <details v-for="(f, i) in data.faqs" :key="f.id" class="faq-item reveal" :style="{ transitionDelay: `${Math.min(i, 6) * 50}ms` }">
            <summary><span class="faq-num">{{ String(i + 1).padStart(2, '0') }}</span><span>{{ f.title }}</span><i>＋</i></summary>
            <p>{{ f.content }}</p>
          </details>
        </div>
      </section>

      <section id="contact" class="section contact">
        <div class="contact-grid">
          <div class="contact-copy reveal">
            <div class="eyebrow">05 — CONTACT</div>
            <h2>开始<br />一个项目</h2>
            <p>留下联系方式，客服会在 2 小时内与您联系。也欢迎直接添加微信沟通。</p>
            <div class="contact-lines" v-if="data.site?.wechat || data.site?.phone">
              <div v-if="data.site?.wechat"><span>WECHAT</span>{{ data.site.wechat }}</div>
              <div v-if="data.site?.phone"><span>TEL</span>{{ data.site.phone }}</div>
            </div>
            <div class="qr" v-if="data.site?.qrcode">
              <img :src="data.site.qrcode" alt="企业微信二维码" />
              <span>企业微信 · 扫码直接聊</span>
            </div>
          </div>
          <form class="form reveal d1" @submit.prevent="submitInquiry">
            <label class="field">
              <span>称呼</span>
              <input v-model="form.name" placeholder="怎么称呼您" maxlength="40" />
            </label>
            <label class="field">
              <span>联系方式</span>
              <input v-model="form.contact" placeholder="微信 / 手机号" maxlength="80" />
            </label>
            <div class="field-row">
              <label class="field">
                <span>想做什么</span>
                <select v-model="form.service">
                  <option value="">请选择（可选）</option>
                  <option v-for="s in data.services" :key="s.code" :value="s.name">{{ s.name }}</option>
                </select>
              </label>
              <label class="field">
                <span>预算</span>
                <select v-model="form.budget">
                  <option value="">请选择（可选）</option>
                  <option>1000 以内</option>
                  <option>1000-5000</option>
                  <option>5000-15000</option>
                  <option>15000 以上</option>
                </select>
              </label>
            </div>
            <label class="field">
              <span>需求说明</span>
              <textarea v-model="form.message" rows="3" placeholder="行业、用途、交期，简单说下即可" maxlength="1000"></textarea>
            </label>
            <button class="btn btn-solid wide" type="submit" :disabled="submitting">{{ submitting ? '提交中…' : '提交咨询' }}</button>
            <p v-if="done" class="done">已收到，我们会尽快与您联系。</p>
          </form>
        </div>
      </section>
    </main>

    <footer class="footer">
      <div class="footer-main">
        <div>
          <div class="footer-brand">{{ data.brand || '御风设计' }}</div>
          <p>{{ data.company || '御风设计文化传播有限公司' }}</p>
          <p class="muted">品牌视觉 / 电商素材 / 文档数据 / 多平台物料</p>
        </div>
        <div class="footer-links">
          <a href="#services">服务</a>
          <a href="#works">案例</a>
          <a href="#process">流程</a>
          <a href="#contact">联系</a>
          <a href="/portal">客户登录</a>
          <a href="/services">服务详情</a>
          <a :href="data.adminUrl || 'https://io.yfdesigns.cc'">后台登录</a>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© {{ new Date().getFullYear() }} {{ data.company || '御风设计文化传播有限公司' }}</span>
        <span>Designed in Hangzhou · Made with care</span>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, onBeforeUnmount } from 'vue'

const data = ref({})
const loading = ref(false)
const submitting = ref(false)
const done = ref(false)
const ready = ref(false)
const form = reactive({ name: '', contact: '', service: '', budget: '', message: '' })
const gallery = [
  { img: 'abstract-g1.webp', caption: '电商视觉示意' },
  { img: 'abstract-g2.webp', caption: '菜单版式示意' },
  { img: 'abstract-g3.webp', caption: '三维渲染示意' },
  { img: 'abstract-g4.webp', caption: '包装渲染示意' },
]
const process = [
  { title: '谈单与报价', desc: '确认用途、预算与交期，给出明确报价与交付清单。' },
  { title: '定金与派单', desc: '定金到账即进派单池，设计师抢单或指定承接。' },
  { title: '初稿与看样', desc: '24 小时内出初稿，客户看样确认方向后再深化。' },
  { title: '交付与小修', desc: '源文件随单交付，48 小时内免费小修。' },
]
let observer = null

const categoryLabel = (c) => ({ PL: '平面 / 视觉', VI: '品牌', EC: '电商', DATA: '数据' }[c] || '设计')

function coverStyle(c) {
  if (c.image) {
    return {
      backgroundImage: `linear-gradient(180deg, rgba(14,14,17,.05) 30%, rgba(14,14,17,.55) 100%), url(/cases/${c.image})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }
  }
  return { background: `linear-gradient(135deg, ${c.cover_color || '#b38b52'} 0%, #101014 92%)` }
}

async function load() {
  loading.value = true
  try {
    const resp = await fetch('/api/public/site')
    data.value = await resp.json()
    if (data.value?.brand) document.title = `${data.value.brand} · ${data.value.site?.title || '品牌与电商视觉服务'}`
  } finally {
    loading.value = false
    requestAnimationFrame(() => { ready.value = true })
    setTimeout(reveal, 60)
  }
}

function reveal() {
  const els = document.querySelectorAll('.reveal')
  if (!('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('in')); return }
  observer = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); observer.unobserve(e.target) }
  }, { threshold: 0.12 })
  els.forEach((el) => observer.observe(el))
}

async function submitInquiry() {
  if (!form.name || !form.contact) return
  submitting.value = true
  try {
    await fetch('/api/public/inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    done.value = true
    Object.assign(form, { name: '', contact: '', service: '', budget: '', message: '' })
  } finally {
    submitting.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => { if (observer) observer.disconnect() })
</script>

<style scoped>
.site {
  --ink: #0e0e11;
  --paper: #f4f0e8;
  --paper-2: #ece6da;
  --gold: #b1894f;
  --muted: #8b857a;
  --line: rgba(14, 14, 17, 0.12);
  min-height: 100vh;
  background: var(--paper);
  color: var(--ink);
  font-family: "Inter", "PingFang SC", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;
  overflow-x: hidden;
}
.site::before {
  content: "";
  position: fixed; inset: 0; pointer-events: none; z-index: 1;
  opacity: .35;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='0.05'/%3E%3C/svg%3E");
}
::selection { background: var(--ink); color: var(--paper); }
.reveal { opacity: 0; transform: translateY(26px); transition: opacity .8s cubic-bezier(.2,.7,.2,1), transform .8s cubic-bezier(.2,.7,.2,1); }
.reveal.in { opacity: 1; transform: none; }
.d1 { transition-delay: .12s } .d2 { transition-delay: .22s } .d3 { transition-delay: .32s } .d4 { transition-delay: .42s }

/* nav */
.nav { position: fixed; top: 0; left: 0; right: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 18px 5vw; color: var(--paper); mix-blend-mode: normal; background: linear-gradient(180deg, rgba(14,14,17,.82), rgba(14,14,17,0)); }
.brand { display: flex; align-items: center; gap: 12px; text-decoration: none; color: inherit; }
.mono { width: 38px; height: 38px; border: 1px solid rgba(244,240,232,.55); display: grid; place-items: center; font-family: Georgia, serif; font-size: 15px; letter-spacing: 1px; }
.brand-text { display: flex; flex-direction: column; line-height: 1.25; }
.brand-text b { font-size: 16px; font-weight: 600; letter-spacing: .18em; }
.brand-text em { font-style: normal; font-size: 10px; letter-spacing: .14em; color: rgba(244,240,232,.6); }
.links { display: flex; gap: 28px; }
.links a { color: rgba(244,240,232,.78); text-decoration: none; font-size: 12px; letter-spacing: .22em; text-transform: uppercase; position: relative; padding-bottom: 4px; }
.links a::after { content: ""; position: absolute; left: 0; bottom: 0; width: 0; height: 1px; background: var(--paper); transition: width .3s; }
.links a:hover { color: var(--paper); } .links a:hover::after { width: 100%; }
.nav-cta { color: var(--ink); background: var(--paper); text-decoration: none; font-size: 12px; letter-spacing: .18em; padding: 10px 18px; transition: background .3s, color .3s; }
.nav-cta:hover { background: var(--gold); color: #fff; }

/* hero */
.hero { min-height: 100vh; padding: 22vh 6vw 8vh; background: radial-gradient(1200px 600px at 78% 18%, rgba(177,137,79,.16), transparent 60%), linear-gradient(180deg, #0e0e11 0%, #131318 100%); color: var(--paper); position: relative; display: flex; align-items: center; }
.hero-inner { max-width: 1080px; }
.eyebrow { font-size: 11px; letter-spacing: .32em; text-transform: uppercase; color: var(--gold); margin-bottom: 26px; }
.hero .eyebrow { color: rgba(177,137,79,.95); }
h1 { font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif; font-size: clamp(44px, 7.2vw, 104px); line-height: 1.12; letter-spacing: .02em; font-weight: 500; margin: 0 0 28px; }
.gold { color: var(--gold); }
.lead { max-width: 620px; color: rgba(244,240,232,.72); font-size: 16px; line-height: 1.9; margin: 0 0 40px; }
.hero-actions { display: flex; gap: 14px; flex-wrap: wrap; margin-bottom: 64px; }
.btn { display: inline-flex; align-items: center; justify-content: center; padding: 14px 26px; font-size: 12px; letter-spacing: .2em; text-decoration: none; border: 1px solid transparent; cursor: pointer; transition: all .3s; }
.btn-solid { background: var(--gold); color: #fff; border-color: var(--gold); }
.btn-solid:hover { background: transparent; color: var(--gold); }
.btn-ghost { border-color: rgba(244,240,232,.35); color: var(--paper); }
.btn-ghost:hover { border-color: var(--paper); background: rgba(244,240,232,.08); }
.hero-meta { display: flex; gap: 56px; flex-wrap: wrap; border-top: 1px solid rgba(244,240,232,.14); padding-top: 26px; }
.hero-meta div { display: flex; flex-direction: column; gap: 6px; }
.hero-meta b { font-family: Georgia, serif; font-size: 26px; font-weight: 400; color: var(--paper); }
.hero-meta span { font-size: 11px; letter-spacing: .18em; color: rgba(244,240,232,.5); }
.hero-side { position: absolute; right: 5vw; bottom: 8vh; writing-mode: vertical-rl; font-size: 10px; letter-spacing: .34em; color: rgba(244,240,232,.35); }

/* ticker */
.ticker { overflow: hidden; background: var(--ink); border-top: 1px solid rgba(244,240,232,.08); border-bottom: 1px solid rgba(244,240,232,.08); padding: 14px 0; }
.ticker-track { display: flex; gap: 26px; white-space: nowrap; animation: slide 38s linear infinite; color: rgba(244,240,232,.55); font-size: 11px; letter-spacing: .3em; }
.ticker i { color: var(--gold); font-style: normal; }
@keyframes slide { from { transform: translateX(0) } to { transform: translateX(-50%) } }

/* sections */
.section { padding: 11vh 6vw; max-width: 1240px; margin: 0 auto; position: relative; }
.section-head { margin-bottom: 56px; }
.section-head h2 { font-family: "Songti SC", "STSong", Georgia, serif; font-size: clamp(30px, 3.6vw, 48px); font-weight: 500; margin: 14px 0 12px; letter-spacing: .02em; }
.section-head p { color: var(--muted); font-size: 14px; line-height: 1.8; max-width: 640px; margin: 0; }

/* services */
.service-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
.service { display: grid; grid-template-columns: 64px 1fr 140px 130px 24px; align-items: center; gap: 18px; padding: 22px 8px; border-bottom: 1px solid var(--line); transition: background .3s, color .3s, padding .3s; }
.service:hover { background: var(--ink); color: var(--paper); padding-left: 20px; }
.service .num { font-family: Georgia, serif; font-size: 13px; color: var(--gold); }
.service .name { font-family: "Songti SC", "STSong", Georgia, serif; font-size: clamp(18px, 1.8vw, 24px); }
.service .cat { font-size: 11px; letter-spacing: .16em; color: var(--muted); }
.service:hover .cat { color: rgba(244,240,232,.5); }
.service .price { font-size: 14px; text-align: right; font-family: Georgia, serif; }
.service .price.muted { font-size: 12px; }
.service .arrow { text-align: right; opacity: 0; transition: opacity .3s; }
.service:hover .arrow { opacity: 1; color: var(--gold); }

/* works */
.work-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 36px 40px; }
.work { background: transparent; }
.work-cover { position: relative; height: 300px; overflow: hidden; display: flex; align-items: flex-end; justify-content: space-between; padding: 20px; color: rgba(255,255,255,.85); transition: transform .6s cubic-bezier(.2,.7,.2,1); background-size: cover; background-position: center; }
.work-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: transform .6s cubic-bezier(.2,.7,.2,1); }
.work:hover .work-img { transform: scale(1.02); }
.work-cover .work-index, .work-cover .work-cat { position: relative; z-index: 1; text-shadow: 0 1px 12px rgba(0,0,0,.55); }
.work-cover::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(14,14,17,0) 45%, rgba(14,14,17,.55) 100%); z-index: 0; }

/* gallery */
.gallery-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
.gallery-item { margin: 0; }
.gallery-item img { width: 100%; aspect-ratio: 4 / 5; object-fit: cover; display: block; filter: saturate(.95); transition: transform .6s cubic-bezier(.2,.7,.2,1), filter .6s; }
.gallery-item:hover img { transform: scale(1.02); filter: saturate(1.06); }
.gallery-item figcaption { font-size: 11px; letter-spacing: .16em; color: var(--muted); padding-top: 8px; }

/* qr */
.qr { margin-top: 30px; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.qr img { width: 160px; background: #fff; padding: 8px; }
.qr span { font-size: 10px; letter-spacing: .2em; color: rgba(244,240,232,.5); }
.work:hover .work-cover { transform: scale(1.015); }
.work-index { font-family: Georgia, serif; font-size: 13px; letter-spacing: .2em; opacity: .8; }
.work-cat { font-size: 11px; letter-spacing: .22em; text-transform: uppercase; }
.work-info { padding-top: 18px; }
.work-info h3 { font-family: "Songti SC", "STSong", Georgia, serif; font-size: 24px; font-weight: 500; margin: 0 0 6px; }
.work-meta { font-size: 12px; letter-spacing: .12em; color: var(--muted); }
.work-info p { color: #4a463f; font-size: 13px; line-height: 1.8; margin: 10px 0; }
.work-tags span { display: inline-block; font-size: 10px; letter-spacing: .12em; border: 1px solid var(--line); padding: 3px 8px; margin: 0 6px 6px 0; color: var(--muted); }
.work:nth-child(even) { transform: translateY(44px); }

/* process */
.process-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 28px; border-top: 1px solid var(--line); padding-top: 34px; }
.step-num { font-family: Georgia, serif; font-size: 34px; color: var(--gold); }
.step h3 { font-size: 16px; margin: 14px 0 10px; letter-spacing: .04em; }
.step p { font-size: 13px; color: var(--muted); line-height: 1.8; margin: 0; }
.process-note { margin-top: 40px; font-size: 12px; letter-spacing: .14em; color: var(--muted); border-top: 1px solid var(--line); padding-top: 20px; }

/* faq */
.faq-list { border-top: 1px solid var(--line); }
.faq-item { border-bottom: 1px solid var(--line); padding: 18px 0; }
.faq-item summary { display: flex; align-items: center; gap: 18px; cursor: pointer; list-style: none; font-family: "Songti SC", "STSong", Georgia, serif; font-size: 18px; }
.faq-item summary::-webkit-details-marker { display: none; }
.faq-num { font-family: Georgia, serif; font-size: 12px; color: var(--gold); letter-spacing: .1em; }
.faq-item summary i { margin-left: auto; font-style: normal; color: var(--gold); transition: transform .3s; }
.faq-item[open] summary i { transform: rotate(45deg); }
.faq-item p { color: #4a463f; font-size: 14px; line-height: 1.9; margin: 14px 0 4px 46px; }

/* contact */
.contact { background: var(--ink); color: var(--paper); max-width: none; margin: 0; padding: 13vh 8vw; }
.contact .eyebrow { color: var(--gold); }
.contact-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 80px; max-width: 1200px; margin: 0 auto; }
.contact-copy h2 { font-family: "Songti SC", "STSong", Georgia, serif; font-size: clamp(36px, 4.4vw, 64px); line-height: 1.2; font-weight: 500; margin: 18px 0 22px; }
.contact-copy p { color: rgba(244,240,232,.6); line-height: 1.9; font-size: 14px; max-width: 420px; }
.contact-lines { margin-top: 34px; display: grid; gap: 14px; font-size: 15px; }
.contact-lines span { display: block; font-size: 10px; letter-spacing: .24em; color: rgba(244,240,232,.4); margin-bottom: 4px; }
.form { display: grid; gap: 20px; }
.field { display: grid; gap: 8px; }
.field span { font-size: 10px; letter-spacing: .24em; color: rgba(244,240,232,.45); text-transform: uppercase; }
.field input, .field select, .field textarea { background: transparent; border: none; border-bottom: 1px solid rgba(244,240,232,.22); color: var(--paper); font-size: 15px; padding: 8px 0; outline: none; transition: border-color .3s; font-family: inherit; }
.field input::placeholder, .field textarea::placeholder { color: rgba(244,240,232,.3); }
.field input:focus, .field select:focus, .field textarea:focus { border-color: var(--gold); }
.field select option { background: var(--ink); color: var(--paper); }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
.btn.wide { width: 100%; margin-top: 6px; }
.done { color: var(--gold); font-size: 13px; letter-spacing: .08em; }

/* footer */
.footer { background: #08080a; color: rgba(244,240,232,.6); padding: 60px 6vw 30px; }
.footer-main { display: flex; justify-content: space-between; gap: 40px; flex-wrap: wrap; border-bottom: 1px solid rgba(244,240,232,.1); padding-bottom: 34px; }
.footer-brand { font-family: Georgia, "Songti SC", serif; font-size: 26px; color: var(--paper); letter-spacing: .12em; }
.footer-main p { margin: 8px 0 0; font-size: 12px; letter-spacing: .08em; }
.footer-main .muted { color: rgba(244,240,232,.35); }
.footer-links { display: flex; gap: 24px; flex-wrap: wrap; }
.footer-links a { color: rgba(244,240,232,.55); text-decoration: none; font-size: 12px; letter-spacing: .18em; }
.footer-links a:hover { color: var(--paper); }
.footer-bottom { display: flex; justify-content: space-between; gap: 20px; flex-wrap: wrap; padding-top: 24px; font-size: 11px; letter-spacing: .1em; color: rgba(244,240,232,.35); }

@media (max-width: 960px) {
  .nav { padding: 14px 5vw; } .links { display: none; }
  .hero { padding-top: 18vh; } .hero-meta { gap: 28px; } .hero-side { display: none; }
  .service { grid-template-columns: 40px 1fr 100px 20px; } .service .cat { display: none; }
  .work-grid { grid-template-columns: 1fr; } .work:nth-child(even) { transform: none; }
  .gallery-grid { grid-template-columns: repeat(2, 1fr); }
  .process-grid { grid-template-columns: repeat(2, 1fr); }
  .contact-grid { grid-template-columns: 1fr; gap: 48px; }
  .field-row { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .reveal { opacity: 1; transform: none; transition: none; }
  .ticker-track { animation: none; }
}
</style>
