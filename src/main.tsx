
import React from 'react'
import {createRoot} from 'react-dom/client'
import App from '../../src/renderer/src/App'
import {useApp} from '../../src/renderer/src/store/app'
import {createData} from './data'
import {createModels} from './models'
import {llm,group} from './requests'
import './settings.css'
import './workspace.css'

function selectFile(accept:string):Promise<File|undefined>{
  return new Promise(resolve=>{
    const input=document.createElement('input')
    input.type='file';input.accept=accept
    input.onchange=()=>resolve(input.files?.[0])
    input.oncancel=()=>resolve(undefined)
    input.click()
  })
}
const noop=()=>{}, subscribe=()=>noop
const sys={
  pushState:noop,
  async saveText({defaultName,content}:{defaultName:string;content:string}){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}))
    a.download=defaultName
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    return {ok:true,path:defaultName}
  },
  async readText(){
    const file=await selectFile('.json,.txt')
    if(!file||file.size>10_000_000)return {ok:false}
    return {ok:true,content:await file.text(),path:file.name}
  },
  async importImage(){
    const file=await selectFile('image/png,image/jpeg,image/webp')
    if(!file)return {canceled:true}
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>8_000_000)return {ok:false,error:'请选择不超过 8 MB 的 PNG、JPEG 或 WebP'}
    const reader=new FileReader()
    return new Promise(resolve=>{
      reader.onload=()=>resolve({ok:true,url:reader.result})
      reader.onerror=()=>resolve({ok:false})
      reader.readAsDataURL(file)
    })
  },
  openExternal(url:string){
    if(/^https:\/\/(github\.com\/SakuraMotion\/PurismCore\/|www\.live2d\.com\/)/.test(url))window.open(url,'_blank','noopener,noreferrer')
  }
}
Object.assign(window,{yuki:{
  ...createData(),models:createModels(),llm,group,sys,
  skills:{list:async()=>[],read:async()=>''},
  tts:{onStreamStart:subscribe,onPcm:subscribe,onStreamClip:subscribe,onStreamEnd:subscribe,cancelGroup:noop},
  pet:{onFromPet:subscribe,toPet:noop,pushLipSync:noop},
  dsh:{onUpdateState:subscribe},input:{onSend:subscribe}
}})
window.addEventListener('keydown',e=>{
  if(e.ctrlKey&&e.altKey&&e.code==='KeyY'){e.preventDefault();useApp.getState().setTab('agent')}
})
window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin||e.data?.type!=='yumechat/visible')return
  document.documentElement.toggleAttribute('data-agent',!e.data.visible)
  if(!e.data.visible)document.querySelectorAll('video,audio').forEach(m=>(m as HTMLMediaElement).pause())
  document.dispatchEvent(new Event('visibilitychange'))
})
createRoot(document.getElementById('root')!).render(<App/>)
