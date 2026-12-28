<script setup>
document.title = '轩铭2512 - 管理后台'
const endyear = new Date().getFullYear()
import icon from '@opentiny/vue-icon'
import router from '../../router'
import { deleteCookie, getCookie } from '../../util'
const tabs = [
  {
    id: 'userlist',
    label: '用户管理',
    customIcon: icon.IconGroup()
  },
  {
    id: 'banloglist',
    label: '违规记录管理',
    customIcon: icon.IconWarning()
  },
  {
    id: 'baxklist',
    label: '备案许可管理',
    customIcon: icon.IconCheckedTrue()
  },
  {
    id: '',
    label: '产品用户列表',
    customIcon: icon.IconGroup(),
    children: [
      {
        id: 'ssluserlist',
        label: 'SSL 证书',
        customIcon: icon.IconCheckedTrue()
      },
      {
        id: 'passworduserlist',
        label: '密码智能备忘录',
        customIcon: icon.IconLock()
      },
      {
        id: 'todouserlist',
        label: '智能待办',
        customIcon: icon.IconCheckedTrue()
      },
      {
        id: 'todoteamlist',
        label: '智能待办团队',
        customIcon: icon.IconCheckedTrue()
      }
    ]
  },
  {
    id: '',
    label: '产品会员管理',
    customIcon: icon.IconCheckedTrue(),
    children: [
      {
        id: 'vipcodelist',
        label: '兑换码',
        customIcon: icon.IconCheckedTrue()
      },
      {
        id: 'viploglist',
        label: '开通记录',
        customIcon: icon.IconEditorList()
      }
    ]
  },
  {
    id: 'pushlist',
    label: '产品推送管理',
    customIcon: icon.IconPublicNotice()
  },
  {
    id: '',
    label: '资源管理',
    customIcon: icon.IconApp(),
    children: [
      {
        id: 'resourcelist',
        label: '资源管理',
        customIcon: icon.IconApp()
      },
      {
        id: 'reviewresource',
        label: '资源审核',
        customIcon: icon.IconEyeopen()
      }
    ]
  },
  {
    id: '',
    label: 'SSL 证书管理',
    customIcon: icon.IconCheckedTrue(),
    children: [
      {
        id: 'ssllimitchangelist',
        label: '额度管理',
        customIcon: icon.IconTotal()
      },
      {
        id: 'sslpayorderlist',
        label: '支付订单管理',
        customIcon: icon.IconPurchasePlannedOrder()
      }
    ]
  },
  {
    id: 'notice',
    label: '通知管理',
    customIcon: icon.IconPublicNotice()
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
    router.push('/product/account/login?product=admin')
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
          router.push('/product/account/login?product=admin')
          TinyModal.message({
            message: '已退出登录',
            status: 'success'
          })
        }
      }
    })
  } else {
    if (data.id) {
      router.push('/product/admin/' + data.id)
    }
  }
}
</script>

<template>
  <div class="container">
    <div class="header">
      <div class="sp">
        <img class="tx" src="/logo.jpg" loading="lazy"></img>
        <div class="header-title">管理后台</div>
      </div>
    </div>
    <div class="main">
      <tiny-tree-menu :data="tabs" :show-filter="false" @node-click="tabClick"></tiny-tree-menu>
      <router-view class="tab-container"></router-view>
    </div>
    <div class="empty"></div>
    <div class="footer">
      <div class="cz">
        <div class="footer-text">Copyright © 2025-{{ endyear }} Zhang Xuanming. All Rights Reserved. 张轩铭 版权所有</div>
        <div class="sp">
          <a class="footer-text" href="/product/baxk/jqcx?baxknumber=轩铭2512品备3号-W" target="_blank">轩铭2512品备3号-W</a>
          <tiny-divider direction="vertical"></tiny-divider>
          <div class="footer-text">Version 1.4.1</div>
          <tiny-divider direction="vertical"></tiny-divider>
          <router-link class="footer-text" to="/product/updatelog/admin" target="_blank">更新日志</router-link>
        </div>
      </div>
    </div>
  </div>
</template>