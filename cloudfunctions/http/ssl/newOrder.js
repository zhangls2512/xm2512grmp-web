'use strict'
exports.main = async (event) => {
  const tcb = require('@cloudbase/node-sdk')
  const net = require('net')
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
  let csr = ''
  let domains = []
  let replacecertificate = ''
  let desc = ''
  let keytype = ''
  let keysize = ''
  if (typeof (requestdata.replaceCertificate) == 'string') {
    replacecertificate = requestdata.replaceCertificate
  }
  if (typeof (requestdata.desc) == 'string' && requestdata.desc.length <= 20) {
    desc = requestdata.desc
  }
  if (typeof (requestdata.csr) != 'string' || !requestdata.csr) {
    if (!Array.isArray(requestdata.domains)) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的domains参数'
      }
    }
    if (requestdata.domains.some(item => typeof (item) != 'string' || !item)) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的domains参数'
      }
    }
    domains = [...new Set(requestdata.domains)]
    if (domains.length == 0 || domains.length > 100) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的domains参数'
      }
    }
    const validkeytypes = ['rsa', 'ecdsa']
    if (!validkeytypes.includes(requestdata.keyType)) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的keyType参数'
      }
    }
    keytype = requestdata.keyType
    const validrsakeysizes = [2048, 3072, 4096]
    const validecdsakeysizes = ['prime256v1', 'secp384r1']
    if (requestdata.keyType == 'rsa' && !validrsakeysizes.includes(requestdata.keySize)) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的keySize参数'
      }
    }
    if (requestdata.keyType == 'ecdsa' && !validecdsakeysizes.includes(requestdata.keySize)) {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的keySize参数'
      }
    }
    keysize = requestdata.keySize
  } else {
    try {
      const csrres = acme.crypto.getCsrInfo(requestdata.csr)
      const san = csrres.subjectAltName
      if (san.some(item => typeof (item) != 'string' || !item)) {
        return {
          errCode: 1001,
          errMsg: '请求参数错误',
          errFix: '传递有效的csr参数'
        }
      }
      domains = [...new Set(san)]
      if (domains.length == 0 || domains.length > 100) {
        return {
          errCode: 1001,
          errMsg: '请求参数错误',
          errFix: '传递有效的csr参数'
        }
      }
      csr = requestdata.csr
      const keyres = acme.crypto.getKeyInfo(csrres.publicKey)
      if (!keyres) {
        return {
          errCode: 1001,
          errMsg: '请求参数错误',
          errFix: '传递有效的csr参数'
        }
      } else {
        keytype = keyres.keyType.toLowerCase()
        if (keyres.keyType == 'RSA') {
          keysize = keyres.keyBits
        }
        if (keyres.keyType == 'ECDSA') {
          keysize = keyres.curveName
        }
      }
    } catch {
      return {
        errCode: 1001,
        errMsg: '请求参数错误',
        errFix: '传递有效的csr参数'
      }
    }
  }
  const validenvironmenttypes = ['production', 'staging']
  if (!validenvironmenttypes.includes(requestdata.environmentType)) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的environmentType参数'
    }
  }
  const validcertificatetypes = ['classic', 'shortlived', 'tlsserver']
  if (!validcertificatetypes.includes(requestdata.certificateType)) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的certificateType参数'
    }
  }
  if (requestdata.certificateType != 'shortlived' && domains.some(item => net.isIP(item))) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的certificateType参数'
    }
  }
  if (requestdata.certificateType != 'classic' && domains.length > 25) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的certificateType参数'
    }
  }
  const validautoneworder = ['ari', 'nearexpire', 'close']
  if (!validautoneworder.includes(requestdata.autoNewOrder)) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的autoNewOrder参数'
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
      apiName: 'ssl_newOrder'
    }
  })
  if (res.result.errCode != 0) {
    return res.result
  } else {
    const userres = await db.collection('productuser').where({
      product: 'ssl',
      uid: res.result.account._id
    }).get()
    const userdata = userres.data[0]
    if (requestdata.environmentType == 'production' && userdata.productionLimit <= 0) {
      return {
        errCode: 8000,
        errMsg: '额度耗尽',
        errFix: '无修复建议'
      }
    }
    if (requestdata.environmentType == 'staging' && userdata.stagingLimit <= 0) {
      return {
        errCode: 8000,
        errMsg: '额度耗尽',
        errFix: '无修复建议'
      }
    }
    let directoryurl = ''
    if (requestdata.environmentType == 'production') {
      directoryurl = 'https://acme-v02.api.letsencrypt.org/directory'
    }
    if (requestdata.environmentType == 'staging') {
      directoryurl = 'https://acme-staging-v02.api.letsencrypt.org/directory'
    }
    const accountkey = userdata.accountKey[requestdata.environmentType]
    if (!accountkey) {
      return {
        errCode: 8001,
        errMsg: 'ACME账户已停用',
        errFix: '无修复建议'
      }
    }
    const acmeclient = new acme.client.AcmeClient({
      directoryUrl: directoryurl,
      accountKey: accountkey
    })
    let acmeorder = {}
    try {
      const acmeorderres = await acmeclient.newOrder({
        domains: domains,
        profile: requestdata.certificateType,
        replaceCertificate: replacecertificate
      })
      acmeorder = acmeorderres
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
    const orderres = await db.collection('sslorder').add({
      ariEndDate: 0,
      ariStartDate: 0,
      autoNewOrder: requestdata.autoNewOrder,
      certificate: [],
      certificateEndDate: 0,
      certificateStartDate: 0,
      certificateType: requestdata.certificateType,
      createDate: Date.now(),
      csr: csr,
      desc: desc,
      domains: domains,
      environmentType: requestdata.environmentType,
      isAutoNewOrder: false,
      isNoticeCertificateNearexpire: false,
      isNoticeOrderNearexpire: false,
      keySize: keysize,
      keyType: keytype,
      orderEndDate: Date.parse(acmeorder.orderInfo.expires),
      orderUrl: acmeorder.orderUrl,
      privateKey: '',
      status: 'pending',
      uid: res.result.account._id
    })
    if (requestdata.environmentType == 'production') {
      await db.collection('productuser').where({
        product: 'ssl',
        uid: res.result.account._id
      }).update({
        productionLimit: db.command.inc(-1)
      })
      await db.collection('ssllimitchange').add({
        changeType: 'minus',
        date: Date.now(),
        number: 1,
        reason: '新增订单（ID：' + orderres.id + '）',
        uid: res.result.account._id
      })
      if (userdata.productionLimit == 1) {
        app.callFunction({
          name: 'sendEmail',
          data: {
            uid: res.result.account._id,
            noticeName: 'ssl_email_limitempty',
            subject: 'SSL证书产品额度耗尽通知',
            text: '您的账号“SSL证书”产品额度已耗尽。'
          }
        })
        app.callFunction({
          name: 'sendWebhook',
          data: {
            uid: res.result.account._id,
            data: {
              noticeName: 'ssl_webhook_limitempty'
            }
          }
        })
      }
    }
    if (requestdata.environmentType == 'staging') {
      await db.collection('productuser').where({
        product: 'ssl',
        uid: res.result.account._id
      }).update({
        stagingLimit: db.command.inc(-1)
      })
    }
    if (userdata.setting.autoSetDns) {
      try {
        const authorizations = await acme.api.getOrderAuthorization(acmeorder.orderUrl)
        const allauthorizations = authorizations.filter(item => item.status == 'pending' && item.challenges.find(challenge => challenge.type.startsWith('dns-')))
        if (userdata.setting.autoSubmitChallengeVerify == 'afterverify') {
          const dnspersistauthorizations = allauthorizations.filter(item => item.challenges.find(challenge => challenge.type == 'dns-persist-01'))
          for (let i = 0; i < dnspersistauthorizations.length; i++) {
            try {
              const aitem = dnspersistauthorizations[i]
              const verifyres = await acmeclient.verify({
                authorization: aitem,
                type: 'dns-persist-01'
              })
              if (verifyres) {
                await acmeclient.respondChallenge(aitem.challenges.find(challenge => challenge.type == 'dns-persist-01').url)
                dnspersistauthorizations[i] = ''
              }
            } catch {
            }
          }
        }
        const dnstasks = []
        allauthorizations.filter(item => item && item.challenges.find(challenge => challenge.type == 'dns-01')).forEach(aitem => {
          userdata.dns.forEach(dnsitem => {
            dnsitem.domains.forEach(dnsdomain => {
              if (dnsdomain && aitem.identifier.value.endsWith(dnsdomain) && dnsitem.keyId && dnsitem.keySecret) {
                dnstasks.push({
                  accountKey: accountkey,
                  authorization: aitem,
                  directoryUrl: directoryurl,
                  dnsConfig: dnsitem,
                  domain: aitem.identifier.value,
                  error: '',
                  orderId: orderres.id,
                  status: 'setpending',
                  uid: item.uid,
                  updateDate: Date.now()
                })
              }
            })
          })
        })
        dnstasks.forEach(async (item) => {
          db.collection('dnstask').add(item)
        })
      } catch {
      }
    }
    return {
      errCode: 0,
      errMsg: '成功'
    }
  }
}