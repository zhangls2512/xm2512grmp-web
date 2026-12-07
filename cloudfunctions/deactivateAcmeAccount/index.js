'use strict'
exports.main = async (event) => {
  const tcb = require('@cloudbase/node-sdk')
  const acme = require('nodejs-acmeclient')
  const nodemailer = require('nodemailer')
  const app = tcb.init()
  const auth = app.auth()
  const db = app.database()
  const nodemailertransport = nodemailer.createTransport({
    host: 'smtp.qq.com',
    secure: true,
    auth: {
      user: 'zhangls2512@vip.qq.com',
      pass: process.env.mailtoken
    }
  })
  try {
    if (typeof (event.accessToken) != 'string' && typeof (event.accessKey) != 'string') {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的accessToken或accessKey参数'
      }
    }
    const validaccounttypes = ['production', 'staging']
    if (!validaccounttypes.includes(event.accountType)) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的accountType参数'
      }
    }
    let directoryurl = ''
    if (event.accountType == 'production') {
      directoryurl = 'https://acme-v02.api.letsencrypt.org/directory'
    }
    if (event.accountType == 'staging') {
      directoryurl = 'https://acme-staging-v02.api.letsencrypt.org/directory'
    }
    let type = ''
    let code = ''
    if (event.accessToken) {
      type = 'accesstoken'
      code = event.accessToken
    } else {
      if (!event.accessKey) {
        return {
          errCode: 1001,
          errMsg: '请求参数错误',
          errFix: '传递有效的accessKey参数'
        }
      }
      type = 'accesskey'
      code = event.accessKey
    }
    const res = await app.callFunction({
      name: 'authCheck',
      data: {
        type: type,
        data: {
          code: code,
          requestIp: auth.getClientIP()
        },
        permission: [],
        service: ['ssl'],
        apiName: 'ssl_deactivateAcmeAccount'
      }
    })
    if (res.result.errCode != 0) {
      return res.result
    } else {
      const uid = res.result.account._id
      const orderres = await db.collection('sslorder').where({
        environmentType: event.accountType,
        uid: uid
      }).limit(1).get()
      if (orderres.data.length > 0) {
        return {
          errCode: 8000,
          errMsg: 'ACME账户存在订单',
          errFix: '无修复建议'
        }
      }
      const userres = await db.collection('productuser').where({
        product: 'ssl',
        uid: uid
      }).get()
      const accountkey = userres.data[0].accountKey
      if (!accountkey[event.accountType]) {
        return {
          errCode: 8001,
          errMsg: 'ACME账户已停用',
          errFix: '无修复建议'
        }
      }
      try {
        await acme.api.deactivateAccount({
          directoryUrl: directoryurl,
          accountKey: accountkey[event.accountType]
        })
      } catch (err) {
        if (err.detail) {
          return {
            errCode: 8002,
            errMsg: 'CA返回错误，错误信息：' + err.detail,
            errFix: '联系客服'
          }
        }
        if (err.code) {
          return {
            errCode: 8003,
            errMsg: '请求CA服务器失败，错误信息：' + err.code,
            errFix: '联系客服'
          }
        }
        throw err
      }
      accountkey[event.accountType] = ''
      await db.collection('productuser').where({
        product: 'ssl',
        uid: uid
      }).update({
        accountKey: accountkey
      })
      return {
        errCode: 0,
        errMsg: '成功'
      }
    }
  } catch (err) {
    await nodemailertransport.sendMail({
      from: 'zhangls2512@vip.qq.com',
      to: '2300990296@qq.com',
      subject: '接口内部错误通知',
      text: '接口：deactivateAcmeAccount\n堆栈：' + err.stack
    })
    return {
      errCode: 5000,
      errMsg: '内部错误',
      errFix: '联系客服'
    }
  }
}