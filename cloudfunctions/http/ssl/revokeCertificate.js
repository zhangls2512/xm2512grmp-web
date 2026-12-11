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
  const validreasons = [0, 1, 4, 5]
  if (!validreasons.includes(requestdata.reason)) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的reason参数'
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
      permission: [],
      service: ['ssl'],
      apiName: 'ssl_revokeCertificate'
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
    if (data.certificate.length == 0) {
      return {
        errCode: 8001,
        errMsg: '订单下无证书',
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
    if (!accountkey && !data.privateKey) {
      return {
        errCode: 8002,
        errMsg: 'ACME账户已停用且订单无私钥',
        errFix: '无修复建议'
      }
    }
    let certificatekey = ''
    if (!accountkey) {
      const certificatekeyres = await app.downloadFile({
        fileID: data.privateKey
      })
      certificatekey = certificatekeyres.fileContent.toString()
    }
    const certificateres = await app.downloadFile({
      fileID: data.certificate[0].value
    })
    try {
      await acme.api.revokeCertificate({
        directoryUrl: directoryurl,
        accountKey: accountkey,
        certificateKey: certificatekey,
        certificate: certificateres.fileContent.toString(),
        reason: requestdata.reason
      })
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
    const certificates = data.certificate.map(item => item.value)
    if (data.privateKey) {
      certificates.push(data.privateKey)
    }
    await app.deleteFile({
      fileList: certificates
    })
    await db.collection('sslorder').where({
      _id: requestdata.orderId
    }).update({
      privateKey: '',
      certificate: []
    })
    return {
      errCode: 0,
      errMsg: '成功'
    }
  }
}