import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import Portal from './views/Portal.vue'

const app = createApp(Portal)
app.use(ElementPlus, { locale: zhCn })
app.mount('#app')
