<script setup>
document.title = '轩铭2512 - SSL 证书 - 修改模板'
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import request from '../../request'
import router from '../../router'
import { getCookie } from '../../util'
const route = useRoute()
const id = route.query.id
let accesstoken = ''
async function load() {
  accesstoken = await getCookie('accessToken')
  if (accesstoken) {
    get()
  }
}
load()
const domains = ref([])
const domain = ref('')
const desc = ref('')
async function get() {
  const res = await request({
    apiPath: '/ssl/getTemplateInfo',
    body: {
      accessToken: accesstoken,
      id: id
    }
  })
  domains.value = res.data.domains
  desc.value = res.data.desc
}
function add() {
  if (domains.value.length >= 100) {
    TinyModal.message({
      message: '最多添加 100 个域名 / IP 地址',
      status: 'warning'
    })
    return
  }
  if (!domain.value) {
    TinyModal.message({
      message: '请输入域名 / IP 地址',
      status: 'warning'
    })
    return
  }
  if (domains.value.includes(domain.value)) {
    TinyModal.message({
      message: '域名 / IP 地址已存在',
      status: 'warning'
    })
    return
  }
  domains.value.push(domain.value)
  domain.value = ''
}
function remove(index) {
  domains.value.splice(index, 1)
}
async function updateTemplate() {
  if (domains.value.length == 0) {
    TinyModal.message({
      message: '请添加域名 / IP 地址',
      status: 'warning'
    })
    return
  }
  await request({
    apiPath: '/ssl/updateTemplate',
    body: {
      accessToken: accesstoken,
      id: id,
      domains: domains.value,
      desc: desc.value
    }
  })
  TinyModal.message({
    message: '修改成功',
    status: 'success'
  })
  router.push('/product/ssl/templatelist')
}
</script>

<template>
  <div class="cz">
    <tiny-breadcrumb>
      <tiny-breadcrumb-item :to="{ path: '/product/ssl/templatelist' }" label="模板管理"></tiny-breadcrumb-item>
      <tiny-breadcrumb-item :to="{ path: '/product/ssl/updatetemplate' }" label="修改模板"></tiny-breadcrumb-item>
    </tiny-breadcrumb>
    <tiny-form>
      <tiny-form-item label="域名">
        <div class="cz">
          <div class="sp">
            <tiny-input v-model="domain" placeholder="请输入域名 / IP 地址"></tiny-input>
            <tiny-button type="success" @click="add">添加</tiny-button>
          </div>
          <div v-for="item, index in domains" class="sp">
            <tiny-tag type="info">{{ item }}</tiny-tag>
            <tiny-button type="danger" @click="remove(index)">删除</tiny-button>
          </div>
        </div>
      </tiny-form-item>
      <tiny-form-item label="备注">
        <tiny-input v-model="desc" clearable show-word-limit maxlength="20" placeholder="请输入备注（可选）"></tiny-input>
      </tiny-form-item>
      <tiny-form-item>
        <tiny-button type="info" @click="updateTemplate">修改</tiny-button>
      </tiny-form-item>
    </tiny-form>
  </div>
</template>