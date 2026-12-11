'use strict'
exports.main = async (event) => {
  const tcb = require('@cloudbase/node-sdk')
  const acme = require('nodejs-acmeclient')
  const app = tcb.init()
  const db = app.database()
  if (event.httpMethod != 'POST') {
    return {
      errCode: 1000,
      errMsg: '请求方法错误',
      errFix: '使用POST方法请求'
    }
  }
  const requestdata = JSON.parse(event.body)
  if (typeof (requestdata.accessToken) != 'string' && typeof (requestdata.accessKey) != 'string') {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的accessToken或accessKey参数'
    }
  }
  if (typeof (requestdata.orderId) != 'string' || requestdata.orderId.length != 32) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的orderId参数'
    }
  }
  if (typeof (requestdata.url) != 'string' || !requestdata.url) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的url参数'
    }
  }
  let type = ''
  let code = ''
  if (requestdata.accessToken) {
    type = 'accesstoken'
    code = requestdata.accessToken
  } else {
    if (!requestdata.accessKey) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的accessKey参数'
      }
    }
    type = 'accesskey'
    code = requestdata.accessKey
  }
  const res = await app.callFunction({
    name: 'authCheck',
    data: {
      type: type,
      data: {
        code: code,
        requestIp: event.headers['x-real-ip']
      },
      permission: ['account', 'ssl'],
      service: ['ssl'],
      apiName: 'ssl_respondChallenge'
    }
  })
  if (res.result.errCode != 0) {
    return res.result
  } else {
    const uid = res.result.account._id
    const orderres = await db.collection('sslorder').where({
      _id: requestdata.orderId,
      uid: uid
    }).get()
    if (orderres.data.length == 0) {
      return {
        errCode: 8000,
        errMsg: '订单不存在',
        errFix: '无修复建议'
      }
    }
    const data = orderres.data[0]
    if (data.orderEndDate < Date.now()) {
      return {
        errCode: 8001,
        errMsg: '订单已截止',
        errFix: '无修复建议'
      }
    }
    const authorization = await acme.api.getOrderAuthorization(data.orderUrl)
    let challenge
    authorization.forEach(aitem => {
      challenge = aitem.challenges.find(citem => citem.url == requestdata.url)
    })
    if (!challenge) {
      return {
        errCode: 8002,
        errMsg: '挑战不存在',
        errFix: '无修复建议'
      }
    }
    if (challenge.status != 'pending') {
      return {
        errCode: 8003,
        errMsg: '挑战已验证',
        errFix: '无修复建议'
      }
    }
    const userres = await db.collection('productuser').where({
      product: 'ssl',
      uid: uid
    }).get()
    let directoryurl = ''
    if (data.environmentType == 'production') {
      directoryurl = 'https://acme-v02.api.letsencrypt.org/directory'
    }
    if (data.environmentType == 'staging') {
      directoryurl = 'https://acme-staging-v02.api.letsencrypt.org/directory'
    }
    const accountkey = userres.data[0].accountKey[data.environmentType]
    if (!accountkey) {
      return {
        errCode: 8004,
        errMsg: 'ACME账户已停用',
        errFix: '无修复建议'
      }
    }
    try {
      await acme.api.respondChallenge({
        directoryUrl: directoryurl,
        accountKey: accountkey,
        challengeUrl: requestdata.url
      })
      return {
        errCode: 0,
        errMsg: '成功'
      }
    } catch (err) {
      if (err.detail) {
        return {
          errCode: 8005,
          errMsg: 'CA返回错误，错误信息：' + err.detail,
          errFix: '联系客服'
        }
      }
      if (err.code) {
        return {
          errCode: 8006,
          errMsg: '请求CA服务器失败，错误信息：' + err.code,
          errFix: '联系客服'
        }
      }
      throw err
    }
  }
}