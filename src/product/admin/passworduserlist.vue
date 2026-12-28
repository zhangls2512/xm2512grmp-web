<script setup>
document.title = '轩铭2512 - 管理后台 - 产品用户列表 - 密码智能备忘录'
import { ref } from 'vue'
import request from '../../request'
import { getCookie, time } from '../../util'
let accesstoken = ''
async function load() {
  accesstoken = await getCookie('accessToken')
  if (accesstoken) {
    get()
  }
}
load()
const data = ref([])
const currentpage = ref(1)
const pagesize = ref(10)
const total = ref(0)
const uid = ref('')
function formatVipenddate(t) {
  const vipenddate = t.cellValue
  if (vipenddate == -1) {
    return '无'
  }
  if (vipenddate == 0) {
    return '终身'
  }
  if (vipenddate > 0) {
    return time(vipenddate)
  }
}
async function get() {
  data.value = []
  const countres = await request({
    apiPath: '/admin/getProductUserCount',
    body: {
      accessToken: accesstoken,
      product: 'password'
    }
  })
  total.value = countres.count
  const res = await request({
    apiPath: '/admin/getProductUserList',
    body: {
      accessToken: accesstoken,
      product: 'password',
      skip: (currentpage.value - 1) * pagesize.value,
      limit: pagesize.value
    }
  })
  data.value = res.data
}
async function currentpageChange(t) {
  currentpage.value = t
  get()
}
async function pagesizeChange(t) {
  pagesize.value = t
  get()
}
async function search() {
  if (!uid.value) {
    get()
    return
  }
  if (uid.value && uid.value.length != 32) {
    TinyModal.message({
      message: '请输入有效的 UID',
      status: 'warning'
    })
    return
  }
  currentpage.value = 1
  total.value = 0
  data.value = []
  const res = await request({
    apiPath: '/admin/searchProductUser',
    body: {
      accessToken: accesstoken,
      product: 'password',
      uid: uid.value
    }
  })
  total.value = res.data.length
  data.value = res.data
}
</script>

<template>
  <div class="cz">
    <div class="sp">
      <tiny-input v-model="uid" clearable minlength="32" maxlength="32" placeholder="请输入 UID"></tiny-input>
      <tiny-button type="info" @click="search">搜索</tiny-button>
    </div>
    <tiny-grid :data="data">
      <tiny-grid-column field="uid" title="UID" align="center"></tiny-grid-column>
      <tiny-grid-column field="vipEndDate" title="会员到期时间" align="center"
        :format-text="formatVipenddate"></tiny-grid-column>
    </tiny-grid>
    <tiny-pager mode="number" :current-page="currentpage" :page-size="pagesize" :page-sizes="[5, 10, 15, 20]"
      :total="total" @current-change="currentpageChange" @size-change="pagesizeChange"></tiny-pager>
  </div>
</template>