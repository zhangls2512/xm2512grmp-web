<script setup>
document.title = '轩铭2512 - 统一账号 - 账号管理 - 登录日志'
import { ref } from 'vue'
import request from '../../request'
import { getCookie } from '../../util'
let accesstoken = ''
async function load() {
  accesstoken = await getCookie('accessToken')
  if (accesstoken) {
    get()
  }
}
load()
const loginlog = ref([])
async function get() {
  const res = await request({
    apiPath: '/account/getLoginLog',
    body: {
      accessToken: accesstoken
    }
  })
  const typemap = {
    emailcode: '邮箱验证码',
    mfa: 'MFA',
    password: '密码',
    passkey: '通行密钥',
    ticket: '票证',
    sslwxxcx: 'SSL 证书（微信小程序）',
    huawei: '华为账号'
  }
  const outloginlog = res.data.map(item => ({
    ...item,
    verifyType: typemap[item.verifyType]
  }))
  loginlog.value = outloginlog
}
</script>

<template>
  <div>
    <tiny-alert :closable="false" description="仅展示近 30 天最多 10 条最新登录日志。"></tiny-alert>
    <tiny-grid :data="loginlog">
      <tiny-grid-column field="verifyType" title="验证方式" align="center"></tiny-grid-column>
      <tiny-grid-column field="ipAddress" title="地点" align="center"></tiny-grid-column>
      <tiny-grid-column field="ip" title="IP" align="center"></tiny-grid-column>
      <tiny-grid-column field="ua" title="UserAgent" align="center"></tiny-grid-column>
      <tiny-grid-column field="date" title="时间" align="center" format-text="longDateTime"></tiny-grid-column>
    </tiny-grid>
  </div>
</template>