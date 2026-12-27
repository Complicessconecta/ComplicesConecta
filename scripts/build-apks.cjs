const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const androidDir = path.join(rootDir, 'android');
const apksOutputDir = path.join(rootDir, 'apks');
const debugApkSrc = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'complicesconecta-debug-beta-2.2.apk');
const releaseApkSrc = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'ComplicesConecta-Release-2.2.apk');

console.log('🚀 Iniciando proceso de build para Complices Conecta (v2.2 / v2.2-beta)...');

// 1. Crear directorio apks en la raíz si no existe, o limpiar APKs previas
if (!fs.existsSync(apksOutputDir)) {
  fs.mkdirSync(apksOutputDir, { recursive: true });
} else {
  console.log('🧹 Limpiando APKs previas en el directorio apks/...');
  const existingFiles = fs.readdirSync(apksOutputDir);
  for (const file of existingFiles) {
    if (file.endsWith('.apk')) {
      fs.unlinkSync(path.join(apksOutputDir, file));
      console.log(`   - Eliminada: ${file}`);
    }
  }
}

// 2. Sincronizar proyecto Capacitor con Android
console.log('📱 Ejecutando sincronización de Capacitor con Android...');
execSync('npm run cap:sync:android', { cwd: rootDir, stdio: 'inherit' });

// 3. Ejecutar Gradle clean assembleDebug assembleRelease
console.log('🛠️ Compilando APKs Debug y Release con Gradle...');
const isWin = process.platform === 'win32';
const gradlewCmd = isWin ? '.\\gradlew.bat' : './gradlew';
execSync(`${gradlewCmd} clean assembleDebug assembleRelease`, { cwd: androidDir, stdio: 'inherit' });

// 4. Copiar APKs generadas a la carpeta apks/ de la raíz
if (fs.existsSync(debugApkSrc)) {
  const destDebug = path.join(apksOutputDir, 'complicesconecta-debug-beta-2.2.apk');
  fs.copyFileSync(debugApkSrc, destDebug);
  console.log(`✅ APK Debug Beta v2.2 generada con éxito: apks/complicesconecta-debug-beta-2.2.apk`);
} else {
  console.error('❌ No se encontró la APK Debug generada.');
}

if (fs.existsSync(releaseApkSrc)) {
  const destRelease = path.join(apksOutputDir, 'ComplicesConecta-Release-2.2.apk');
  fs.copyFileSync(releaseApkSrc, destRelease);
  console.log(`✅ APK Release v2.2 generada con éxito: apks/ComplicesConecta-Release-2.2.apk`);
} else {
  console.error('❌ No se encontró la APK Release generada.');
}

console.log('🎉 Proceso de build completado.');
