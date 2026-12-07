'use strict'
exports.main = async (event) => {
  const tcb = require('@cloudbase/node-sdk')
  const axios = require('axios')
  const crypto = require('crypto')
  const fs = require('fs')
  const jsonwebtoken = require('jsonwebtoken')
  const moment = require('moment-timezone')
  const nodemailer = require('nodemailer')
  const app = tcb.init()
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
    let aid = ''
    let product = ''
    let productwz = ''
    if (event.notificationMetaData.packageName == 'com.zhangxm.aipasswordmemo') {
      aid = '6917568345502278703'
      product = 'password'
      productwz = '密码智能备忘录'
    }
    if (event.notificationMetaData.packageName == 'com.zhangxm.aitodo') {
      aid = '6917571182378882466'
      product = 'todo'
      productwz = '智能待办'
    }
    const body = {
      purchaseToken: event.notificationMetaData.purchaseToken,
      purchaseOrderId: event.notificationMetaData.purchaseOrderId
    }
    const jwt = jsonwebtoken.sign({
      iss: '62471dcb-a075-46e4-95ec-d37e99dc1c8d',
      aud: 'iap-v1',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60,
      aid: aid,
      digest: crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex')
    }, fs.readFileSync(__dirname + '/privatekey.txt', 'utf-8'), {
      algorithm: 'ES256',
      header: {
        kid: '131ad2fc-d07d-4a0d-b09d-aa569c0dbe25',
        typ: 'JWT',
        alg: 'ES256'
      }
    })
    const authorization = 'Bearer ' + jwt
    let queryurl = ''
    let confirmurl = ''
    if (event.notificationMetaData.type == 2) {
      queryurl = 'https://iap.cloud.huawei.com/subscription/harmony/v1/application/subscription/status/query'
      confirmurl = 'https://iap.cloud.huawei.com/subscription/harmony/v1/application/purchase/shipped/confirm'
    } else {
      queryurl = 'https://iap.cloud.huawei.com/order/harmony/v1/application/order/status/query'
      confirmurl = 'https://iap.cloud.huawei.com/order/harmony/v1/application/purchase/shipped/confirm'
    }
    try {
      const queryres = await axios.post(queryurl, body, {
        headers: {
          Authorization: authorization
        }
      })
      if (queryres.data.responseCode != 0) {
        return {
          errCode: 8000,
          errMsg: '查询订单详情失败，原因：' + queryres.data.responseMessage,
          errFix: '联系客服'
        }
      }
      let jws = ''
      if (event.notificationMetaData.type == 2) {
        jws = queryres.data.jwsSubGroupStatus
      } else {
        jws = queryres.data.jwsPurchaseOrder
      }
      const payload = jsonwebtoken.decode(jws)
      let productid = ''
      let purchaseorderid = ''
      let uid = ''
      let typewz = ''
      let duration = -1
      if (event.notificationMetaData.type == 2) {
        productid = payload.lastSubscriptionStatus.lastPurchaseOrder.productId
        purchaseorderid = payload.lastSubscriptionStatus.lastPurchaseOrder.purchaseOrderId
        uid = payload.lastSubscriptionStatus.lastPurchaseOrder.developerPayload
        typewz = '自动续订'
      } else {
        productid = payload.productId
        purchaseorderid = payload.purchaseOrderId
        uid = payload.developerPayload
        typewz = '开通'
      }
      if (productid == 'DC3GXhbuWbw7tkpC') {
        duration = 0
      }
      if (productid == 'iqKBj_k_muJcd3yc' || productid == 'XBCGwpIuyeAPvuk2') {
        duration = 20
      }
      if (productid == 'CG3_PfAJZa84niLQ' || productid == 'QIX7fU1KM3.IMVyb') {
        duration = 30
      }
      if (productid == 'eD9OBaei.m7VJUo_' || productid == 'jYXNGP2VEuQOoXPA') {
        duration = 90
      }
      if (productid == 'ZiRMWWgpOAXq3ErF' || productid == 'Y3V08cwoFrvLTPR7') {
        duration = 365
      }
      if (product == 'password') {
        const userres = await db.collection('productuser').where({
          product: product,
          uid: uid
        }).get()
        let vipenddate = userres.data[0].vipEndDate
        if (vipenddate == 0) {
          return {
            errCode: 8001,
            errMsg: '已是终身会员',
            errFix: '无修复建议'
          }
        }
        try {
          const confirmres = await axios.post(confirmurl, body, {
            headers: {
              Authorization: authorization
            }
          })
          if (confirmres.data.responseCode != 0) {
            return {
              errCode: 8002,
              errMsg: '订单确认发货失败，原因：' + queryres.data.responseMessage,
              errFix: '联系客服'
            }
          }
          let vipenddatewz = ''
          if (duration == 0) {
            await db.collection('productuser').where({
              product: product,
              uid: uid
            }).update({
              vipEndDate: 0
            })
            vipenddatewz = '终身'
          } else {
            if (vipenddate < Date.now()) {
              vipenddate = Date.now()
            }
            await db.collection('productuser').where({
              product: product,
              uid: uid
            }).update({
              vipEndDate: vipenddate + duration * 86400000
            })
            vipenddatewz = moment(vipenddate + duration * 86400000).tz('Asia/Shanghai').format('YYYY年MM月DD日 HH:mm')
          }
          await db.collection('viplog').add({
            date: Date.now(),
            duration: duration,
            info: purchaseorderid,
            product: product,
            type: 'pay',
            uid: uid
          })
          const accountres = await db.collection('account').where({
            _id: uid
          }).get()
          const email = accountres.data[0].email
          if (email) {
            await nodemailertransport.sendMail({
              from: 'zhangls2512@vip.qq.com',
              to: email,
              subject: '会员' + typewz + '成功通知',
              text: '您的账号“' + productwz + '”产品会员' + typewz + '成功。\n到期时间：' + vipenddatewz + '\n订单号：' + purchaseorderid
            })
          }
          return {
            errCode: 0,
            errMsg: '成功'
          }
        } catch (err) {
          return {
            errCode: 8002,
            errMsg: '订单确认发货失败，原因：' + err.response.data.responseMessage,
            errFix: '联系客服'
          }
        }
      }
      if (product == 'todo') {
        if (productid == 'iqKBj_k_muJcd3yc') {
          try {
            const confirmres = await axios.post(confirmurl, body, {
              headers: {
                Authorization: authorization
              }
            })
            if (confirmres.data.responseCode != 0) {
              return {
                errCode: 8002,
                errMsg: '订单确认发货失败，原因：' + queryres.data.responseMessage,
                errFix: '联系客服'
              }
            }
            await db.collection('productuser').where({
              product: product,
              uid: uid
            }).update({
              backupMaxCount: db.command.inc(duration)
            })
            await db.collection('viplog').add({
              date: Date.now(),
              duration: duration,
              info: purchaseorderid,
              product: product,
              type: 'pay',
              uid: uid
            })
            const accountres = await db.collection('account').where({
              _id: uid
            }).get()
            const email = accountres.data[0].email
            if (email) {
              await nodemailertransport.sendMail({
                from: 'zhangls2512@vip.qq.com',
                to: email,
                subject: '永久云备份空间到账成功通知',
                text: '您的账号“' + productwz + '”产品永久云备份空间到账成功。\n个数：' + duration + '\n订单号：' + purchaseorderid
              })
            }
            return {
              errCode: 0,
              errMsg: '成功'
            }
          } catch (err) {
            return {
              errCode: 8002,
              errMsg: '订单确认发货失败，原因：' + err.response.data.responseMessage,
              errFix: '联系客服'
            }
          }
        }
        if (productid == 'XBCGwpIuyeAPvuk2') {
          try {
            const confirmres = await axios.post(confirmurl, body, {
              headers: {
                Authorization: authorization
              }
            })
            if (confirmres.data.responseCode != 0) {
              return {
                errCode: 8002,
                errMsg: '订单确认发货失败，原因：' + queryres.data.responseMessage,
                errFix: '联系客服'
              }
            }
            await db.collection('todoteamaccount').where({
              teamId: uid,
              admin: true
            }).update({
              userMaxCount: db.command.inc(duration / 5),
              todoMaxCount: db.command.inc(duration)
            })
            await db.collection('viplog').add({
              date: Date.now(),
              duration: duration,
              info: purchaseorderid,
              product: 'todoteam',
              type: 'pay',
              uid: uid
            })
            return {
              errCode: 0,
              errMsg: '成功'
            }
          } catch (err) {
            return {
              errCode: 8002,
              errMsg: '订单确认发货失败，原因：' + err.response.data.responseMessage,
              errFix: '联系客服'
            }
          }
        }
      }
    } catch (err) {
      return {
        errCode: 8000,
        errMsg: '查询订单详情失败，原因：' + err.response.data.responseMessage,
        errFix: '联系客服'
      }
    }
  } catch (err) {
    await nodemailertransport.sendMail({
      from: 'zhangls2512@vip.qq.com',
      to: '2300990296@qq.com',
      subject: '接口内部错误通知',
      text: '接口：openVip\n堆栈：' + err.stack
    })
    return {
      errCode: 5000,
      errMsg: '内部错误',
      errFix: '联系客服'
    }
  }
}