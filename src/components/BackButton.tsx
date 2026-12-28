import React from 'react'

import { NavigationProp, ParamListBase } from '@react-navigation/native'

import IconButton from '../components/IconButton'
import Log from '../lib/Log'
import { useTheme } from '../theme'

type Props = {
  navigation: NavigationProp<ParamListBase>
}

const BackButton = ({ navigation }: Props) => {
  const theme = useTheme()

  const onPress = () => {
    Log.debug('BackButton:onPress')
    navigation.goBack()
  }

  return (
    <IconButton
      containerStyle={{ padding: theme.margin.common }}
      onPress={onPress}
      icon={{ name: 'chevron-left', size: theme.icon.size.xxl, color: theme.color.icon.system.brand }}
    />
  )
}

export default BackButton
