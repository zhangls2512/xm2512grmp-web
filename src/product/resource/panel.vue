<script setup>
document.title = '轩铭2512 - 资源 - 个人中心'
import icon from '@opentiny/vue-icon'
import router from '../../router'
import { deleteCookie, getCookie } from '../../util'
const tabs = [
  {
    id: 'addlist',
    label: '我的资源',
    customIcon: icon.IconAddCircle()
  },
  {
    id: 'notice',
    label: '通知管理',
    customIcon: icon.IconPublicNotice()
  },
  {
    id: 'setting',
    label: '功能设置',
    customIcon: icon.IconSetting()
  },
  {
    id: 'logout',
    label: '退出登录',
    customIcon: icon.IconGoBack()
  }
]
async function load() {
  const accesstoken = await getCookie('accessToken')
  if (!accesstoken) {
    router.push('/product/account/login?product=resource')
  }
}
load()
function tabClick(data) {
  if (data.id == 'logout') {
    TinyModal.confirm({
      status: 'info',
      title: '提示',
      message: '确定退出登录？',
      events: {
        async confirm() {
          await deleteCookie('accessToken')
          router.push('/product/account/login?product=resource')
          TinyModal.message({
            message: '已退出登录',
            status: 'success'
          })
        }
      }
    })
  } else {
    if (data.id) {
      router.push('/product/resource/' + data.id)
    }
  }
}
</script>

<template>
  <div class="main">
    <tiny-tree-menu :data="tabs" :show-filter="false" @node-click="tabClick"></tiny-tree-menu>
    <router-view class="tab-container"></router-view>
  </div>
</template>