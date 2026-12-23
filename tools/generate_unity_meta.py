#!/usr/bin/env python3
"""Generate deterministic Unity .meta GUIDs for all C# scripts and the Bootstrap scene."""
import os, hashlib, glob

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
UP = os.path.join(ROOT, 'UnityProject')

def guid_for(path):
    rel = os.path.relpath(path, UP).replace('\\', '/')
    return hashlib.md5(('ArchiveStrike:' + rel).encode()).hexdigest()

for cs in glob.glob(os.path.join(UP, 'Assets', '**', '*.cs'), recursive=True):
    g = guid_for(cs)
    meta = cs + '.meta'
    if not os.path.exists(meta):
        with open(meta, 'w') as f:
            f.write('fileFormatVersion: 2\nguid: %s\nMonoImporter:\n  externalObjects: {}\n  serializedVersion: 2\n  defaultReferences: []\n  executionOrder: 0\n  icon: {instanceID: 0}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n' % g)

app_cs = os.path.join(UP, 'Assets', 'Scripts', 'Core', 'ArchiveStrikeApp.cs')
app_guid = guid_for(app_cs)
scene_path = os.path.join(UP, 'Assets', 'Scenes', 'Bootstrap.unity')
os.makedirs(os.path.dirname(scene_path), exist_ok=True)
scene_guid = guid_for(scene_path)

scene = """%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!29 &1
OcclusionCullingSettings:
  m_ObjectHideFlags: 0
  serializedVersion: 2
  m_OcclusionBakeSettings:
    smallestOccluder: 5
    smallestHole: 0.25
    backfaceThreshold: 100
  m_SceneGUID: 00000000000000000000000000000000
  m_OcclusionCullingData: {fileID: 0}
--- !u!104 &2
RenderSettings:
  m_ObjectHideFlags: 0
  serializedVersion: 9
  m_Fog: 0
  m_FogColor: {r: 0.74, g: 0.9, b: 1, a: 1}
  m_AmbientMode: 3
  m_AmbientSkyColor: {r: 0.72, g: 0.84, b: 0.98, a: 1}
  m_AmbientEquatorColor: {r: 0.72, g: 0.84, b: 0.98, a: 1}
  m_AmbientGroundColor: {r: 0.72, g: 0.84, b: 0.98, a: 1}
  m_SkyboxMaterial: {fileID: 0}
--- !u!1 &100000
GameObject:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  serializedVersion: 6
  m_Component:
  - component: {fileID: 100001}
  m_Layer: 0
  m_Name: ArchiveStrikeRoot
  m_TagString: Untagged
  m_Icon: {fileID: 0}
  m_NavMeshLayer: 0
  m_StaticEditorFlags: 0
  m_IsActive: 1
--- !u!4 &100001
Transform:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: 100000}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_ConstrainProportionsScale: 0
  m_Children: []
  m_Father: {fileID: 0}
  m_RootOrder: 0
  m_LocalEulerAnglesHint: {x: 0, y: 0, z: 0}
--- !u!114 &100002
MonoBehaviour:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: 100000}
  m_Enabled: 1
  m_EditorHideFlags: 0
  m_Script: {fileID: 11500000, guid: __APP_GUID__, type: 3}
  m_Name: 
  m_EditorClassIdentifier: 
""".replace('__APP_GUID__', app_guid)
with open(scene_path, 'w') as f:
    f.write(scene)
if not os.path.exists(scene_path + '.meta'):
    with open(scene_path + '.meta', 'w') as f:
        f.write('fileFormatVersion: 2\nguid: %s\nDefaultImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n' % scene_guid)

ebs = """%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1045 &1
EditorBuildSettings:
  m_ObjectHideFlags: 0
  serializedVersion: 2
  m_Scenes:
  - enabled: 1
    path: Assets/Scenes/Bootstrap.unity
    guid: __SCENE_GUID__
  m_configObjects: {}
""".replace('__SCENE_GUID__', scene_guid)
with open(os.path.join(UP, 'ProjectSettings', 'EditorBuildSettings.asset'), 'w') as f:
    f.write(ebs)

print('Generated metas + Bootstrap.unity (ArchiveStrikeApp guid %s, scene guid %s)' % (app_guid, scene_guid))
