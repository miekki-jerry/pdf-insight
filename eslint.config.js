import js from '@eslint/js'
import ts from 'typescript-eslint'
export default [
  { ignores: ['dist/**', '.vercel/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { rules: { 'no-console': 'error', '@typescript-eslint/no-explicit-any': 'error' } },
]
