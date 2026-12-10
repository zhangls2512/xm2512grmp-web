'use strict'
exports.main = async () => {
  const tcb = require('@cloudbase/node-sdk')
  const acme = require('nodejs-acmeclient')
  const app = tcb.init()
  const db = app.database()
  const arires = await db.collection('sslorder').where({
    ariEndDate: db.command.gte(Date.now()),
    ariStartDate: db.command.lte(Date.now()),
    autoNewOrder: 'ari',
    isAutoNewOrder: false,
    status: 'valid'
  }).orderBy('createDate', 'asc').get()
  arires.data.forEach(async (item) => {
    const authres = await app.callFunction({
      name: 'authCheck',
      data: {
        type: 'cloudfunction',
        data: {
          uid: item.uid
        },
        permission: ['account', 'ssl'],
        service: ['ssl']
      }
    })
    if (authres.result.errCode == 0) {
      const userres = await db.collection('productuser').where({
        product: 'ssl',
        uid: item.uid
      }).get()
      const userdata = userres.data[0]
      if (item.environmentType == 'production' && userdata.productionLimit <= 0) {
        app.callFunction({
          name: 'sendEmail',
          data: {
            uid: item.uid,
            noticeName: 'ssl_email_autoneworderresult',
            subject: 'SSL证书产品自动新增续期订单结果',
            text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：额度耗尽。'
          }
        })
        app.callFunction({
          name: 'sendWebhook',
          data: {
            uid: item.uid,
            data: {
              noticeName: 'ssl_webhook_autoneworderresult',
              status: 'fail',
              reason: 'limitempty'
            }
          }
        })
        return
      }
      if (item.environmentType == 'staging' && userdata.stagingLimit <= 0) {
        app.callFunction({
          name: 'sendEmail',
          data: {
            uid: item.uid,
            noticeName: 'ssl_email_autoneworderresult',
            subject: 'SSL证书产品自动新增续期订单结果',
            text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：额度耗尽。'
          }
        })
        app.callFunction({
          name: 'sendWebhook',
          data: {
            uid: item.uid,
            data: {
              noticeName: 'ssl_webhook_autoneworderresult',
              status: 'fail',
              reason: 'limitempty'
            }
          }
        })
        return
      }
      let directoryurl = ''
      if (item.environmentType == 'production') {
        directoryurl = 'https://acme-v02.api.letsencrypt.org/directory'
      }
      if (item.environmentType == 'staging') {
        directoryurl = 'https://acme-staging-v02.api.letsencrypt.org/directory'
      }
      const accountkey = userdata.accountKey[item.environmentType]
      if (accountkey) {
        let replacecertificate = ''
        if (item.certificate.length > 0) {
          const certificateres = await app.downloadFile({
            fileID: item.certificate[0].value
          })
          replacecertificate = certificateres.fileContent.toString()
        }
        const acmeclient = new acme.client.AcmeClient({
          directoryUrl: directoryurl,
          accountKey: accountkey
        })
        let acmeorder
        try {
          const acmeorderres = await acmeclient.newOrder({
            domains: item.domains,
            profile: item.certificateType,
            replaceCertificate: replacecertificate
          })
          acmeorder = acmeorderres
        } catch (err) {
          if (err.detail) {
            app.callFunction({
              name: 'sendEmail',
              data: {
                uid: item.uid,
                noticeName: 'ssl_email_autoneworderresult',
                subject: 'SSL证书产品自动新增续期订单结果',
                text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：CA返回错误，错误信息：' + err.detail + '。'
              }
            })
            app.callFunction({
              name: 'sendWebhook',
              data: {
                uid: item.uid,
                data: {
                  noticeName: 'ssl_webhook_autoneworderresult',
                  status: 'fail',
                  reason: 'caerror',
                  errmsg: err.detail
                }
              }
            })
          }
          return
        }
        if (acmeorder) {
          let desc = item.desc
          if (!desc.endsWith('（自动续期）')) {
            desc = desc + '（自动续期）'
          }
          const orderres = await db.collection('sslorder').add({
            ariEndDate: 0,
            ariStartDate: 0,
            autoNewOrder: item.autoNewOrder,
            certificate: [],
            certificateEndDate: 0,
            certificateStartDate: 0,
            certificateType: item.certificateType,
            createDate: Date.now(),
            csr: item.csr,
            desc: desc,
            domains: item.domains,
            environmentType: item.environmentType,
            isAutoNewOrder: false,
            isNoticeCertificateNearexpire: false,
            isNoticeOrderNearexpire: false,
            keySize: item.keySize,
            keyType: item.keyType,
            orderEndDate: Date.parse(acmeorder.orderInfo.expires),
            orderUrl: acmeorder.orderUrl,
            privateKey: '',
            status: 'pending',
            uid: item.uid
          })
          if (item.environmentType == 'production') {
            await db.collection('productuser').where({
              product: 'ssl',
              uid: item.uid
            }).update({
              productionLimit: db.command.inc(-1)
            })
            await db.collection('ssllimitchange').add({
              changeType: 'minus',
              date: Date.now(),
              number: 1,
              reason: '新增订单（ID：' + orderres.id + '）',
              uid: item.uid
            })
            if (userdata.productionLimit == 1) {
              app.callFunction({
                name: 'sendEmail',
                data: {
                  uid: item.uid,
                  noticeName: 'ssl_email_limitempty',
                  subject: 'SSL证书产品额度耗尽通知',
                  text: '您的账号“SSL证书”产品额度已耗尽。'
                }
              })
              app.callFunction({
                name: 'sendWebhook',
                data: {
                  uid: item.uid,
                  data: {
                    noticeName: 'ssl_webhook_limitempty'
                  }
                }
              })
            }
          }
          if (item.environmentType == 'staging') {
            await db.collection('productuser').where({
              product: 'ssl',
              uid: item.uid
            }).update({
              stagingLimit: db.command.inc(-1)
            })
          }
          await db.collection('sslorder').where({
            _id: item._id
          }).update({
            isAutoNewOrder: true
          })
          app.callFunction({
            name: 'sendEmail',
            data: {
              uid: item.uid,
              noticeName: 'ssl_email_autoneworderresult',
              subject: 'SSL证书产品自动新增续期订单结果',
              text: '您的账号“SSL证书”产品自动新增续期订单成功，新订单ID：' + orderres.id + '。'
            }
          })
          app.callFunction({
            name: 'sendWebhook',
            data: {
              uid: item.uid,
              data: {
                noticeName: 'ssl_webhook_autoneworderresult',
                status: 'success',
                newOrderId: orderres.id
              }
            }
          })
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
        }
      } else {
        app.callFunction({
          name: 'sendEmail',
          data: {
            uid: item.uid,
            noticeName: 'ssl_email_autoneworderresult',
            subject: 'SSL证书产品自动新增续期订单结果',
            text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：ACME账户已停用。'
          }
        })
        app.callFunction({
          name: 'sendWebhook',
          data: {
            uid: item.uid,
            data: {
              noticeName: 'ssl_webhook_autoneworderresult',
              status: 'fail',
              reason: 'acmeaccountdeactivated'
            }
          }
        })
      }
    } else {
      app.callFunction({
        name: 'sendEmail',
        data: {
          uid: item.uid,
          noticeName: 'ssl_email_autoneworderresult',
          subject: 'SSL证书产品自动新增续期订单结果',
          text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：' + authres.result.errMsg + '。'
        }
      })
      app.callFunction({
        name: 'sendWebhook',
        data: {
          uid: item.uid,
          data: {
            noticeName: 'ssl_webhook_autoneworderresult',
            status: 'fail',
            reason: authres.result.errMsg
          }
        }
      })
    }
  })
  const nearexpireres = await db.collection('sslorder').where({
    autoNewOrder: 'nearexpire',
    certificateEndDate: db.command.lte(Date.now() + 259200000),
    isAutoNewOrder: false,
    status: 'valid'
  }).orderBy('createDate', 'asc').get()
  nearexpireres.data.forEach(async (item) => {
    const authres = await app.callFunction({
      name: 'authCheck',
      data: {
        type: 'cloudfunction',
        data: {
          uid: item.uid
        },
        permission: ['account', 'ssl'],
        service: ['ssl']
      }
    })
    if (authres.result.errCode == 0) {
      const userres = await db.collection('productuser').where({
        product: 'ssl',
        uid: item.uid
      }).get()
      const userdata = userres.data[0]
      if (item.environmentType == 'production' && userdata.productionLimit <= 0) {
        app.callFunction({
          name: 'sendEmail',
          data: {
            uid: item.uid,
            noticeName: 'ssl_email_autoneworderresult',
            subject: 'SSL证书产品自动新增续期订单结果',
            text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：额度耗尽。'
          }
        })
        app.callFunction({
          name: 'sendWebhook',
          data: {
            uid: item.uid,
            data: {
              noticeName: 'ssl_webhook_autoneworderresult',
              status: 'fail',
              reason: 'limitempty'
            }
          }
        })
        return
      }
      if (item.environmentType == 'staging' && userdata.stagingLimit <= 0) {
        app.callFunction({
          name: 'sendEmail',
          data: {
            uid: item.uid,
            noticeName: 'ssl_email_autoneworderresult',
            subject: 'SSL证书产品自动新增续期订单结果',
            text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：额度耗尽。'
          }
        })
        app.callFunction({
          name: 'sendWebhook',
          data: {
            uid: item.uid,
            data: {
              noticeName: 'ssl_webhook_autoneworderresult',
              status: 'fail',
              reason: 'limitempty'
            }
          }
        })
        return
      }
      let directoryurl = ''
      if (item.environmentType == 'production') {
        directoryurl = 'https://acme-v02.api.letsencrypt.org/directory'
      }
      if (item.environmentType == 'staging') {
        directoryurl = 'https://acme-staging-v02.api.letsencrypt.org/directory'
      }
      const accountkey = userdata.accountKey[item.environmentType]
      if (accountkey) {
        let replacecertificate = ''
        if (item.certificate.length > 0) {
          const certificateres = await app.downloadFile({
            fileID: item.certificate[0].value
          })
          replacecertificate = certificateres.fileContent.toString()
        }
        const acmeclient = new acme.client.AcmeClient({
          directoryUrl: directoryurl,
          accountKey: accountkey
        })
        let acmeorder
        try {
          const acmeorderres = await acmeclient.newOrder({
            domains: item.domains,
            profile: item.certificateType,
            replaceCertificate: replacecertificate
          })
          acmeorder = acmeorderres
        } catch (err) {
          if (err.detail) {
            app.callFunction({
              name: 'sendEmail',
              data: {
                uid: item.uid,
                noticeName: 'ssl_email_autoneworderresult',
                subject: 'SSL证书产品自动新增续期订单结果',
                text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：CA返回错误，错误信息：' + err.detail + '。'
              }
            })
            app.callFunction({
              name: 'sendWebhook',
              data: {
                uid: item.uid,
                data: {
                  noticeName: 'ssl_webhook_autoneworderresult',
                  status: 'fail',
                  reason: 'caerror',
                  errmsg: err.detail
                }
              }
            })
          }
          return
        }
        if (acmeorder) {
          let desc = item.desc
          if (!desc.endsWith('（自动续期）')) {
            desc = desc + '（自动续期）'
          }
          const orderres = await db.collection('sslorder').add({
            ariEndDate: 0,
            ariStartDate: 0,
            autoNewOrder: item.autoNewOrder,
            certificate: [],
            certificateEndDate: 0,
            certificateStartDate: 0,
            certificateType: item.certificateType,
            createDate: Date.now(),
            csr: item.csr,
            desc: desc,
            domains: item.domains,
            environmentType: item.environmentType,
            isAutoNewOrder: false,
            isNoticeCertificateNearexpire: false,
            isNoticeOrderNearexpire: false,
            keySize: item.keySize,
            keyType: item.keyType,
            orderEndDate: Date.parse(acmeorder.orderInfo.expires),
            orderUrl: acmeorder.orderUrl,
            privateKey: '',
            status: 'pending',
            uid: item.uid
          })
          if (item.environmentType == 'production') {
            await db.collection('productuser').where({
              product: 'ssl',
              uid: item.uid
            }).update({
              productionLimit: db.command.inc(-1)
            })
            await db.collection('ssllimitchange').add({
              changeType: 'minus',
              date: Date.now(),
              number: 1,
              reason: '新增订单（ID：' + orderres.id + '）',
              uid: item.uid
            })
            if (userdata.productionLimit == 1) {
              app.callFunction({
                name: 'sendEmail',
                data: {
                  uid: item.uid,
                  noticeName: 'ssl_email_limitempty',
                  subject: 'SSL证书产品额度耗尽通知',
                  text: '您的账号“SSL证书”产品额度已耗尽。'
                }
              })
              app.callFunction({
                name: 'sendWebhook',
                data: {
                  uid: item.uid,
                  data: {
                    noticeName: 'ssl_webhook_limitempty'
                  }
                }
              })
            }
          }
          if (item.environmentType == 'staging') {
            await db.collection('productuser').where({
              product: 'ssl',
              uid: item.uid
            }).update({
              stagingLimit: db.command.inc(-1)
            })
          }
          await db.collection('sslorder').where({
            _id: item._id
          }).update({
            isAutoNewOrder: true
          })
          app.callFunction({
            name: 'sendEmail',
            data: {
              uid: item.uid,
              noticeName: 'ssl_email_autoneworderresult',
              subject: 'SSL证书产品自动新增续期订单结果',
              text: '您的账号“SSL证书”产品自动新增续期订单成功，新订单ID：' + orderres.id + '。'
            }
          })
          app.callFunction({
            name: 'sendWebhook',
            data: {
              uid: item.uid,
              data: {
                noticeName: 'ssl_webhook_autoneworderresult',
                status: 'success',
                newOrderId: orderres.id
              }
            }
          })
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
        }
      } else {
        app.callFunction({
          name: 'sendEmail',
          data: {
            uid: item.uid,
            noticeName: 'ssl_email_autoneworderresult',
            subject: 'SSL证书产品自动新增续期订单结果',
            text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：ACME账户已停用。'
          }
        })
        app.callFunction({
          name: 'sendWebhook',
          data: {
            uid: item.uid,
            data: {
              noticeName: 'ssl_webhook_autoneworderresult',
              status: 'fail',
              reason: 'acmeaccountdeactivated'
            }
          }
        })
      }
    } else {
      app.callFunction({
        name: 'sendEmail',
        data: {
          uid: item.uid,
          noticeName: 'ssl_email_autoneworderresult',
          subject: 'SSL证书产品自动新增续期订单结果',
          text: '您的账号“SSL证书”产品自动新增续期订单失败，原因：' + authres.result.errMsg + '。'
        }
      })
      app.callFunction({
        name: 'sendWebhook',
        data: {
          uid: item.uid,
          data: {
            noticeName: 'ssl_webhook_autoneworderresult',
            status: 'fail',
            reason: authres.result.errMsg
          }
        }
      })
    }
  })
}