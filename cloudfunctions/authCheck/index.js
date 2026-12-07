'use strict'
exports.main = async (event) => {
  const tcb = require('@cloudbase/node-sdk')
  const axios = require('axios')
  const bcrypt = require('bcrypt')
  const crypto = require('crypto')
  const ipaddr = require('ipaddr.js')
  const nodemailer = require('nodemailer')
  const { sm4 } = require('sm-crypto-v2')
  const speakeasy = require('speakeasy')
  const { nanoid } = await import('nanoid')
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
    const checkdata = event.data
    if (event.type == 'emailcode') {
      const res = await db.collection('emailcode').where({
        email: checkdata.email
      }).get()
      if (res.data.length > 0) {
        const data = res.data[0]
        if (data.verifyTimes >= 5) {
          return {
            errCode: 3013,
            errMsg: '邮箱验证码错误尝试次数过多',
            errFix: '无修复建议'
          }
        }
        if (checkdata.code != data.emailCode) {
          if (Date.now() <= data.timeStamp + 300000 && !data.used && data.verifyTimes < 5) {
            db.collection('emailcode').where({
              email: checkdata.email
            }).update({
              verifyTimes: db.command.inc(1)
            })
          }
          return {
            errCode: 3010,
            errMsg: '邮箱验证码错误',
            errFix: '无修复建议'
          }
        }
        if (Date.now() > data.timeStamp + 300000) {
          return {
            errCode: 3011,
            errMsg: '邮箱验证码已过期',
            errFix: '无修复建议'
          }
        }
        if (data.used) {
          return {
            errCode: 3012,
            errMsg: '邮箱验证码已使用',
            errFix: '无修复建议'
          }
        }
        await db.collection('emailcode').where({
          email: checkdata.email
        }).update({
          used: true
        })
        if (event.permission === false) {
          return {
            errCode: 0,
            errMsg: '成功'
          }
        }
        const accountres = await db.collection('account').where({
          email: checkdata.email
        }).get()
        if (accountres.data.length > 0) {
          const data = accountres.data[0]
          return {
            errCode: 0,
            errMsg: '成功',
            account: data
          }
        }
        return {
          errCode: 3000,
          errMsg: '邮箱未注册账号',
          errFix: '无修复建议'
        }
      }
      return {
        errCode: 3010,
        errMsg: '邮箱验证码错误',
        errFix: '无修复建议'
      }
    }
    if (event.type == 'mfa') {
      const res = await db.collection('account').where({
        email: checkdata.email
      }).get()
      if (res.data.length > 0) {
        const data = res.data[0]
        const mfa = data.mfa
        if (!mfa) {
          return {
            errCode: 3021,
            errMsg: '账号未设置MFA',
            errFix: '无修复建议'
          }
        }
        const result = speakeasy.totp.verify({
          secret: mfa,
          encoding: 'base32',
          token: checkdata.code
        })
        if (!result) {
          return {
            errCode: 3020,
            errMsg: 'MFA错误',
            errFix: '无修复建议'
          }
        }
        return {
          errCode: 0,
          errMsg: '成功',
          account: data
        }
      }
      return {
        errCode: 3000,
        errMsg: '邮箱未注册账号',
        errFix: '无修复建议'
      }
    }
    if (event.type == 'password') {
      const res = await db.collection('account').where({
        email: checkdata.email
      }).get()
      if (res.data.length > 0) {
        const data = res.data[0]
        const password = data.password
        if (!password) {
          return {
            errCode: 3031,
            errMsg: '账号未设置密码',
            errFix: '无修复建议'
          }
        }
        if (data.passwordVerifyTimes >= 5) {
          return {
            errCode: 3032,
            errMsg: '密码错误尝试次数过多',
            errFix: '无修复建议'
          }
        }
        if (!bcrypt.compareSync(checkdata.code, password)) {
          if (data.passwordVerifyTimes == 4) {
            nodemailertransport.sendMail({
              from: 'zhangls2512@vip.qq.com',
              to: checkdata.email,
              subject: '轩铭2512统一账号停用密码验证方式通知',
              text: '您的账号密码错误尝试次数过多，为了保证账号安全，密码验证方式已停用，使用其他验证方式修改密码后可恢复。'
            })
          }
          if (data.passwordVerifyTimes < 5) {
            db.collection('account').where({
              _id: data._id
            }).update({
              passwordVerifyTimes: db.command.inc(1)
            })
          }
          return {
            errCode: 3030,
            errMsg: '密码错误',
            errFix: '无修复建议'
          }
        }
        db.collection('account').where({
          _id: data._id
        }).update({
          passwordVerifyTimes: 0
        })
        return {
          errCode: 0,
          errMsg: '成功',
          account: data
        }
      }
      return {
        errCode: 3000,
        errMsg: '邮箱未注册账号',
        errFix: '无修复建议'
      }
    }
    if (event.type == 'accesstoken') {
      let accesstoken = []
      try {
        accesstoken = sm4.decrypt(checkdata.code, process.env.key).split('\0')
      } catch {
        return {
          errCode: 3040,
          errMsg: '无效的accessToken',
          errFix: '在https://www.zhangls2512.cn/product/account/unfreeze解冻成功后重新登录'
        }
      }
      const uid = accesstoken[0]
      const res = await db.collection('account').where({
        _id: uid
      }).get()
      if (res.data.length > 0) {
        const data = res.data[0]
        if (data.accessToken == '已冻结') {
          return {
            errCode: 3001,
            errMsg: '账号已冻结',
            errFix: '无修复建议'
          }
        }
        if (checkdata.code != data.accessToken) {
          return {
            errCode: 3040,
            errMsg: '无效的accessToken',
            errFix: '无修复建议'
          }
        }
        if (Date.now() > data.endDate) {
          return {
            errCode: 3041,
            errMsg: 'accessToken已过期',
            errFix: '无修复建议'
          }
        }
        if (event.service.some(item => !data.service.includes(item))) {
          return {
            errCode: 3002,
            errMsg: '产品/功能未开通',
            errFix: '无修复建议'
          }
        }
        const permission = data.permission
        if (!event.permission.every(item => permission[item] === true || permission[item] === undefined || (typeof (permission[item]) == 'number' && Date.now() > permission[item]))) {
          return {
            errCode: 3003,
            errMsg: '权限被封禁',
            errFix: '联系客服'
          }
        }
        return {
          errCode: 0,
          errMsg: '成功',
          account: data
        }
      }
      return {
        errCode: 3040,
        errMsg: '无效的accessToken',
        errFix: '在https://www.zhangls2512.cn/product/account/unfreeze解冻成功后重新登录'
      }
    }
    if (event.type == 'accesskey') {
      let accesskey = []
      try {
        accesskey = sm4.decrypt(checkdata.code, process.env.key).split('\0')
      } catch {
        return {
          errCode: 3050,
          errMsg: '无效的accessKey',
          errFix: '新增新的accessKey并使用'
        }
      }
      const uid = accesskey[0]
      const res = await db.collection('account').where({
        _id: uid
      }).get()
      if (res.data.length > 0) {
        const data = res.data[0]
        if (data.accessToken == '已冻结') {
          return {
            errCode: 3001,
            errMsg: '账号已冻结',
            errFix: '无修复建议'
          }
        }
        const accesskeys = data.accessKey
        const accesskeyvalues = accesskeys.map(item => item.value)
        if (!accesskeyvalues.includes(checkdata.code)) {
          return {
            errCode: 3050,
            errMsg: '无效的accessKey',
            errFix: '无修复建议'
          }
        }
        const accesskeyinfo = accesskeys.find(item => item.value == checkdata.code)
        if (Date.now() > accesskeyinfo.endDate && accesskeyinfo.endDate != 0) {
          return {
            errCode: 3051,
            errMsg: 'accessKey已过期',
            errFix: '无修复建议'
          }
        }
        if (!accesskeyinfo.status) {
          return {
            errCode: 3052,
            errMsg: 'accessKey未启用',
            errFix: '无修复建议'
          }
        }
        if (!accesskeyinfo.allowApi.includes(event.apiName)) {
          return {
            errCode: 3053,
            errMsg: 'accessKey无此接口调用权限',
            errFix: '无修复建议'
          }
        }
        if (!accesskeyinfo.allowIp.some(item => ipaddr.parse(checkdata.requestIp).match(ipaddr.parseCIDR(item)))) {
          return {
            errCode: 3054,
            errMsg: '请求IP不在IP白名单内',
            errFix: '无修复建议'
          }
        }
        if (event.service.some(item => !data.service.includes(item))) {
          return {
            errCode: 3002,
            errMsg: '产品/功能未开通',
            errFix: '无修复建议'
          }
        }
        const permission = data.permission
        if (!event.permission.every(item => permission[item] === true || permission[item] === undefined || (typeof (permission[item]) == 'number' && Date.now() > permission[item]))) {
          return {
            errCode: 3003,
            errMsg: '权限被封禁',
            errFix: '联系客服'
          }
        }
        accesskeys.forEach(item => {
          if (item.value == checkdata.code) {
            item.lastUsedDate = Date.now()
          }
        })
        await db.collection('account').where({
          _id: uid
        }).update({
          accessKey: accesskeys
        })
        return {
          errCode: 0,
          errMsg: '成功',
          account: data
        }
      }
      return {
        errCode: 3050,
        errMsg: '无效的accessKey',
        errFix: '新增新的accessKey并使用'
      }
    }
    if (event.type == 'cloudfunction') {
      const res = await db.collection('account').where({
        _id: checkdata.uid
      }).get()
      if (res.data.length > 0) {
        const data = res.data[0]
        if (event.service.some(item => !data.service.includes(item))) {
          return {
            errCode: 3002,
            errMsg: '产品/功能未开通',
            errFix: '无修复建议'
          }
        }
        const permission = data.permission
        if (!event.permission.every(item => permission[item] === true || permission[item] === undefined || (typeof (permission[item]) == 'number' && Date.now() > permission[item]))) {
          return {
            errCode: 3003,
            errMsg: '权限被封禁',
            errFix: '联系客服'
          }
        }
        return {
          errCode: 0,
          errMsg: '成功',
          account: data
        }
      }
      return {
        errCode: 3000,
        errMsg: '账号不存在',
        errFix: '无修复建议'
      }
    }
    if (event.type == 'passkey') {
      const authenticatordatabuffer = Buffer.from(checkdata.authenticatordata, 'base64url')
      if (authenticatordatabuffer.length < 37) {
        return {
          errCode: 3060,
          errMsg: 'authenticatorData校验失败',
          errFix: '无修复建议'
        }
      }
      const rpidhash = authenticatordatabuffer.subarray(0, 32).toString('hex')
      const validrpids = ['zhangls2512.cn', 'www.zhangls2512.cn']
      const validrpidhashs = validrpids.map(item => crypto.createHash('sha256').update(item).digest().toString('hex'))
      if (!validrpidhashs.includes(rpidhash)) {
        return {
          errCode: 3060,
          errMsg: 'rpIdHash校验失败',
          errFix: '无修复建议'
        }
      }
      const flags = authenticatordatabuffer[32].toString(2).padStart(8, '0').split('').reverse().join('')
      if (flags[0] != '1') {
        return {
          errCode: 3060,
          errMsg: 'flagsUP位校验失败',
          errFix: '无修复建议'
        }
      }
      if (flags[1] != '0' || flags[5] != '0') {
        return {
          errCode: 3060,
          errMsg: 'flagsRFU位校验失败',
          errFix: '无修复建议'
        }
      }
      if (flags[2] != '1') {
        return {
          errCode: 3060,
          errMsg: 'flagsUV位校验失败',
          errFix: '无修复建议'
        }
      }
      if (flags[6] != '0') {
        return {
          errCode: 3060,
          errMsg: 'flagsAT位校验失败',
          errFix: '无修复建议'
        }
      }
      if (flags[7] != '0') {
        return {
          errCode: 3060,
          errMsg: 'flagsED位校验失败',
          errFix: '无修复建议'
        }
      }
      const signcount = authenticatordatabuffer.subarray(33, 37).readUInt32BE()
      const passkeyres = await db.collection('externalaccount').where({
        openid: checkdata.credentialid,
        platform: 'passkey',
        uid: checkdata.userhandle
      }).get()
      if (passkeyres.data.length == 0) {
        return {
          errCode: 3061,
          errMsg: '通行密钥不存在',
          errFix: '无修复建议'
        }
      }
      if (signcount <= passkeyres.data[0].signCount && passkeyres.data[0].signCount != 0) {
        return {
          errCode: 3060,
          errMsg: 'signCount校验失败',
          errFix: '无修复建议'
        }
      }
      const clientdatajsonbuffer = Buffer.from(checkdata.clientdatajson, 'base64url')
      let clientdatajson
      try {
        clientdatajson = JSON.parse(clientdatajsonbuffer.toString())
      } catch {
        return {
          errCode: 3060,
          errMsg: 'clientDataJSON校验失败',
          errFix: '无修复建议'
        }
      }
      if (clientdatajson.type != 'webauthn.get') {
        return {
          errCode: 3060,
          errMsg: 'type校验失败',
          errFix: '无修复建议'
        }
      }
      if (clientdatajson.challenge != Buffer.from(String(Date.now()).slice(0, -5) + '00000').toString('base64url')) {
        return {
          errCode: 3060,
          errMsg: 'challenge校验失败',
          errFix: '请重试'
        }
      }
      const derpublickey = ['0417c119785874762ccab8e46a2365a4b878e08c0f740c691a425f028961ca5d9eaa03c7775ba6bb70a8aec1c224b9b71cc19a01a42e37070ce40a78469949afcb', '04a2fb712934bfab9fd7772a184d699db7cd4f68af43f6d4ad832528ccc61d0312c063f41011fbd61367f8064d40e9df77253980bd28fb75ab43a558bcb781b6bd']
      if (clientdatajson.origin != 'https://www.zhangls2512.cn' && (!clientdatajson.origin.startsWith('ohos:app-id:') || !derpublickey.includes(Buffer.from(clientdatajson.origin.slice(12), 'base64').toString('hex')))) {
        return {
          errCode: 3060,
          errMsg: 'origin校验失败',
          errFix: '无修复建议'
        }
      }
      if (clientdatajson.crossOrigin) {
        return {
          errCode: 3060,
          errMsg: 'crossOrigin校验失败',
          errFix: '无修复建议'
        }
      }
      const publickey = crypto.createPublicKey({
        key: Buffer.from(passkeyres.data[0].publicKey, 'base64url'),
        type: 'spki',
        format: 'der'
      })
      const clientdatajsonhash = crypto.createHash('sha256').update(clientdatajsonbuffer).digest()
      const databuffer = Buffer.concat([authenticatordatabuffer, clientdatajsonhash])
      const signaturebuffer = Buffer.from(checkdata.signature, 'base64url')
      if (!crypto.createVerify('sha256').update(databuffer).verify(publickey, signaturebuffer)) {
        return {
          errCode: 3060,
          errMsg: 'signature校验失败',
          errFix: '无修复建议'
        }
      }
      await db.collection('externalaccount').where({
        openid: checkdata.credentialid,
        platform: 'passkey',
        uid: checkdata.userhandle
      }).update({
        signCount: signcount
      })
      const uid = checkdata.userhandle
      const accountres = await db.collection('account').where({
        _id: uid
      }).get()
      return {
        errCode: 0,
        errMsg: '成功',
        account: accountres.data[0]
      }
    }
    if (event.type == 'ticket') {
      const ticketres = await db.collection('ticket').where({
        ticket: checkdata.code
      }).get()
      if (ticketres.data.length == 0) {
        return {
          errCode: 3060,
          errMsg: 'ticket不存在',
          errFix: '无修复建议'
        }
      }
      const ticket = ticketres.data[0]
      if (ticket.endDate < Date.now()) {
        return {
          errCode: 3061,
          errMsg: 'ticket已过期',
          errFix: '无修复建议'
        }
      }
      if (!ticket.uid) {
        return {
          errCode: 3062,
          errMsg: 'ticket未确认',
          errFix: '无修复建议'
        }
      }
      await db.collection('ticket').where({
        _id: ticket._id
      }).remove()
      const accountres = await db.collection('account').where({
        _id: ticket.uid
      }).get()
      return {
        errCode: 0,
        errMsg: '成功',
        account: accountres.data[0]
      }
    }
    if (event.type == 'sslwxxcx') {
      const wxres = await axios.get('https://api.weixin.qq.com/sns/jscode2session?appid=wxd46f84216a1a856e&secret=' + process.env.sslappsecret + '&js_code=' + checkdata.code + '&grant_type=authorization_code')
      if (wxres.data.errcode) {
        return {
          errCode: 3060,
          errMsg: 'code校验失败，原因：' + wxres.data.errmsg,
          errFix: '无修复建议'
        }
      }
      const externalaccount = await db.collection('externalaccount').where({
        openid: wxres.data.openid,
        platform: 'sslwxxcx'
      }).get()
      if (externalaccount.data.length == 0) {
        return {
          errCode: 3061,
          errMsg: '此外部平台账号未绑定账号',
          errFix: '无修复建议'
        }
      }
      await db.collection('externalaccount').where({
        openid: wxres.data.openid,
        platform: 'sslwxxcx'
      }).update({
        sessionKey: wxres.data.session_key
      })
      const uid = externalaccount.data[0].uid
      const accountres = await db.collection('account').where({
        _id: uid
      }).get()
      return {
        errCode: 0,
        errMsg: '成功',
        account: accountres.data[0]
      }
    }
    if (event.type == 'huaweiaipasswordmemoapp' || event.type == 'huaweiaitodoapp') {
      let clientid = ''
      let clientsecret = ''
      if (event.type == 'huaweiaipasswordmemoapp') {
        clientid = '6917568345502278703'
        clientsecret = process.env.huaweiaipasswordmemoappclientsecret
      }
      if (event.type == 'huaweiaitodoapp') {
        clientid = '6917571182378882466'
        clientsecret = process.env.huaweiaitodoappclientsecret
      }
      try {
        const huaweitokenres = await axios.post('https://oauth-login.cloud.huawei.com/oauth2/v3/token', null, {
          params: {
            grant_type: 'authorization_code',
            client_id: clientid,
            client_secret: clientsecret,
            code: checkdata.code
          }
        })
        const huaweitokeninfores = await axios.post('https://oauth-api.cloud.huawei.com/rest.php?nsp_fmt=JSON&nsp_svc=huawei.oauth2.user.getTokenInfo', null, {
          params: {
            access_token: huaweitokenres.data.access_token
          }
        })
        const externalaccount = await db.collection('externalaccount').where({
          openid: huaweitokeninfores.data.union_id,
          platform: 'huawei'
        }).get()
        if (externalaccount.data.length == 0) {
          if (!event.register) {
            return {
              errCode: 3061,
              errMsg: '此外部平台账号未绑定账号',
              errFix: '无修复建议'
            }
          }
          if (event.register) {
            const addres = await db.collection('account').add({
              accessKey: [],
              accessToken: '',
              duration: 7,
              email: '',
              endDate: 0,
              mfa: '',
              password: '',
              passwordVerifyTimes: 0,
              permission: {
                account: true,
                admin: false,
                password: true,
                resource: true,
                resourcecreator: false,
                smdztj: true,
                ssl: true,
                todo: true
              },
              service: []
            })
            const accesstoken = addres.id + '\0' + nanoid(60)
            const encryptaccesstoken = sm4.encrypt(accesstoken, process.env.key)
            await db.collection('account').where({
              _id: addres.id
            }).update({
              accessToken: encryptaccesstoken,
              endDate: Date.now() + 172800000
            })
            await db.collection('externalaccount').add({
              openid: huaweitokeninfores.data.union_id,
              platform: 'huawei',
              uid: addres.id
            })
            const accountres = await db.collection('account').where({
              _id: addres.id
            }).get()
            return {
              errCode: 0,
              errMsg: '成功',
              account: accountres.data[0]
            }
          }
        }
        const uid = externalaccount.data[0].uid
        const accountres = await db.collection('account').where({
          _id: uid
        }).get()
        return {
          errCode: 0,
          errMsg: '成功',
          account: accountres.data[0]
        }
      } catch (err) {
        return {
          errCode: 3060,
          errMsg: 'code校验失败，原因：' + err.response.data.error_description,
          errFix: '无修复建议'
        }
      }
    }
    if (event.type == 'todoteam') {
      const authorization = event.headers.authorization
      if (typeof (authorization) != 'string' || !authorization) {
        return {
          code: 401,
          msg: '账号密码错误'
        }
      }
      if (!authorization.startsWith('Basic ')) {
        return {
          code: 401,
          msg: '账号密码错误'
        }
      }
      function stringsplit(str, sep, num) {
        const origin = str.split(sep)
        if (origin.length <= num) {
          return origin
        } else {
          return origin.slice(0, num - 1).concat(origin.slice(num - 1).join(sep))
        }
      }
      const info = stringsplit(Buffer.from(authorization.replace('Basic ', ''), 'base64').toString(), ':', 3)
      if (info.length != 3) {
        return {
          code: 401,
          msg: '账号密码错误'
        }
      }
      if (info[0].length != 36 || info[1].length != 8 || info[2].length < 8 || info[2].length > 32) {
        return {
          code: 401,
          msg: '账号密码错误'
        }
      }
      const accountres = await db.collection('todoteamaccount').where({
        teamId: info[0],
        userId: info[1]
      }).get()
      if (accountres.data.length == 0) {
        return {
          code: 401,
          msg: '账号密码错误'
        }
      }
      const account = accountres.data[0]
      if (!bcrypt.compareSync(info[2], account.password)) {
        return {
          code: 401,
          msg: '账号密码错误'
        }
      }
      if (!account.userEnabled && !account.admin) {
        return {
          code: 403,
          msg: '账号被管理员禁用'
        }
      }
      let team = {}
      if (!account.admin) {
        const teamres = await db.collection('todoteamaccount').where({
          teamId: info[0],
          admin: true
        }).get()
        team = teamres.data[0]
      }
      if (account.admin) {
        team = account
      }
      if (!team.teamEnabled) {
        return {
          code: 451,
          msg: '团队被封禁'
        }
      }
      return {
        code: 0,
        msg: '成功',
        account: account,
        team: team
      }
    }
  } catch (err) {
    await nodemailertransport.sendMail({
      from: 'zhangls2512@vip.qq.com',
      to: '2300990296@qq.com',
      subject: '接口内部错误通知',
      text: '接口：authCheck\n堆栈：' + err.stack
    })
    return {
      errCode: 5000,
      errMsg: '内部错误',
      errFix: '联系客服'
    }
  }
}