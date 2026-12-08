'use strict'
exports.main = async (event) => {
  const tcb = require('@cloudbase/node-sdk')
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
  if (typeof (requestdata.id) != 'string' || requestdata.id.length != 32) {
    return {
      errCode: 1001,
      errMsg: '请求参数错误',
      errFix: '传递有效的id参数'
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
      apiName: 'ssl_deleteOrder'
    }
  })
  if (res.result.errCode != 0) {
    return res.result
  } else {
    const orderres = await db.collection('sslorder').where({
      _id: requestdata.id,
      uid: res.result.account._id
    }).get()
    if (orderres.data.length == 0) {
      return {
        errCode: 8000,
        errMsg: '订单不存在',
        errFix: '无修复建议'
      }
    }
    const data = orderres.data[0]
    if (!['invalid', 'expired', 'valid'].includes(data.status)) {
      return {
        errCode: 8001,
        errMsg: '订单未失效',
        errFix: '无修复建议'
      }
    }
    if (data.status == 'valid' && data.certificate.length > 0) {
      return {
        errCode: 8002,
        errMsg: '订单下有证书',
        errFix: '吊销证书或等待订单状态变为已过期'
      }
    }
    const dnstaskres = await db.collection('dnstask').where({
      orderId: requestdata.id,
      status: db.command.in(['setpending', 'submitpending'])
    }).limit(1).get()
    if (dnstaskres.data.length > 0) {
      return {
        errCode: 8003,
        errMsg: '存在未结束的DNS自动配置任务',
        errFix: '等待DNS自动配置任务全部结束或手动结束全部DNS自动配置任务'
      }
    }
    let deletefiles = []
    if (data.privateKey) {
      deletefiles.push(data.privateKey)
    }
    const certificatefiles = data.certificate.map(item => item.value)
    deletefiles = deletefiles.concat(certificatefiles)
    if (deletefiles.length != 0) {
      await app.deleteFile({
        fileList: deletefiles
      })
    }
    await db.collection('sslorder').where({
      _id: requestdata.id
    }).remove()
    await db.collection('dnstask').where({
      orderId: requestdata.id
    }).remove()
    return {
      errCode: 0,
      errMsg: '成功'
    }
  }
}