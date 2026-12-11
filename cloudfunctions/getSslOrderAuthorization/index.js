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
    if (typeof (event.id) != 'string' || event.id.length != 32) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的id参数'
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
        permission: [],
        service: ['ssl'],
        apiName: 'ssl_getOrderAuthorization'
      }
    })
    if (res.result.errCode != 0) {
      return res.result
    } else {
      const uid = res.result.account._id
      const orderres = await db.collection('sslorder').where({
        _id: event.id,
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
          errCode: 8002,
          errMsg: 'ACME账户已停用',
          errFix: '无修复建议'
        }
      }
      try {
        const acmeaccounturl = await acme.api.getAccountUrl({
          directoryUrl: directoryurl,
          accountKey: accountkey
        })
        const acmeorderres = await acme.api.getOrderInfo(data.orderUrl)
        const authorization = await acme.api.getOrderAuthorization(data.orderUrl)
        function dnspersist01token(challenge, authorization) {
          const arr = []
          arr.push(challenge['issuer-domain-names'][0])
          arr.push('accounturi=' + acmeaccounturl)
          if (authorization.wildcard) {
            arr.push('policy=wildcard')
          }
          return arr.join(';')
        }
        const result = []
        authorization.forEach((aitem, aindex) => {
          const challenges = []
          aitem.challenges.forEach(citem => {
            const challenge = {
              type: citem.type,
              url: citem.url,
              status: citem.status
            }
            if (citem.validated) {
              challenge.validated = Date.parse(citem.validated)
            }
            if (citem.error) {
              challenge.error = citem.error.detail
            }
            if (citem.type == 'http-01') {
              challenge.name = 'http://' + aitem.identifier.value + '/.well-known/acme-challenge/' + citem.token
            }
            if (citem.type == 'dns-01') {
              challenge.name = '_acme-challenge.' + aitem.identifier.value
            }
            if (citem.type == 'tls-alpn-01') {
              challenge.name = aitem.wildcard ? '*.' + aitem.identifier.value : aitem.identifier.value
            }
            if (citem.type == 'dns-persist-01') {
              challenge.name = '_validation-persist.' + aitem.identifier.value
              challenge.value = dnspersist01token(citem, aitem)
            }
            if (citem.type != 'dns-persist-01') {
              const value = acme.api.getChallengeKeyAuthorization({
                challenge: citem,
                accountKey: accountkey
              })
              if (citem.type == 'tls-alpn-01') {
                challenge.value = value.toString('hex')
              } else {
                challenge.value = value
              }
            }
            challenges.push(challenge)
          })
          result.push({
            url: acmeorderres.authorizations[aindex],
            identifier: aitem.identifier.value,
            wildcard: aitem.wildcard ? true : false,
            status: aitem.status,
            expires: Date.parse(aitem.expires),
            challenges: challenges
          })
        })
        return {
          errCode: 0,
          errMsg: '成功',
          authorization: result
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
    await nodemailertransport.sendMail({
      from: 'zhangls2512@vip.qq.com',
      to: '2300990296@qq.com',
      subject: '接口内部错误通知',
      text: '接口：getSslOrderAuthorization\n堆栈：' + err.stack
    })
    return {
      errCode: 5000,
      errMsg: '内部错误',
      errFix: '联系客服'
    }
  }
}