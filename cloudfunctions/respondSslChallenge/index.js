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
    if (typeof (event.orderId) != 'string' || event.orderId.length != 32) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的orderId参数'
      }
    }
    if (typeof (event.url) != 'string' || !event.url) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的url参数'
      }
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
        permission: ['account', 'ssl'],
        service: ['ssl'],
        apiName: 'ssl_respondChallenge'
      }
    })
    if (res.result.errCode != 0) {
      return res.result
    } else {
      const orderres = await db.collection('sslorder').where({
        _id: event.orderId,
        uid: res.result.account._id
      }).get()
      if (orderres.data.length == 0) {
        return {
          errCode: 8000,
          errMsg: '订单不存在',
          errFix: '无修复建议'
        }
      }
      if (orderres.data[0].status != 'pending') {
        return {
          errCode: 8001,
          errMsg: '订单状态为待授权时才可请求验证挑战',
          errFix: '无修复建议'
        }
      }
      const userres = await db.collection('productuser').where({
        product: 'ssl',
        uid: res.result.account._id
      }).get()
      let directoryurl = ''
      if (orderres.data[0].environmentType == 'production') {
        directoryurl = 'https://acme-v02.api.letsencrypt.org/directory'
      }
      if (orderres.data[0].environmentType == 'staging') {
        directoryurl = 'https://acme-staging-v02.api.letsencrypt.org/directory'
      }
      const accountkey = userres.data[0].accountKey[orderres.data[0].environmentType]
      const authorization = await acme.api.getOrderAuthorization(orderres.data[0].orderUrl)
      if (!authorization.some(item =>
        item.challenges.some(challenge => challenge.url == event.url)
      )) {
        return {
          errCode: 8002,
          errMsg: '挑战不存在',
          errFix: '无修复建议'
        }
      }
      try {
        await acme.api.respondChallenge({
          directoryUrl: directoryurl,
          accountKey: accountkey,
          challengeUrl: event.url
        })
        return {
          errCode: 0,
          errMsg: '成功'
        }
      } catch (err) {
        if (err.detail) {
          return {
            errCode: 8003,
            errMsg: 'CA返回错误，错误信息：' + err.detail,
            errFix: '联系客服'
          }
        }
        if (err.code) {
          return {
            errCode: 8004,
            errMsg: '请求CA服务器失败，错误信息：' + err.code,
            errFix: '联系客服'
          }
        }
        throw err
      }
    }
  } catch (err) {
    if (err.code == 'ETIMEDOUT') {
      return {
        errCode: 8005,
        errMsg: '请求CA服务器超时',
        errFix: '请重试'
      }
    }
    await nodemailertransport.sendMail({
      from: 'zhangls2512@vip.qq.com',
      to: '2300990296@qq.com',
      subject: '接口内部错误通知',
      text: '接口：respondSslChallenge\n堆栈：' + err.stack
    })
    return {
      errCode: 5000,
      errMsg: '内部错误',
      errFix: '联系客服'
    }
  }
}