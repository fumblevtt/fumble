import { BrandVariants, createDarkTheme, createLightTheme, Theme } from "@fluentui/react-components";

const fumbleTheme: BrandVariants = {
    10: "#030303",
    20: "#171717",
    30: "#252525",
    40: "#313131",
    50: "#3D3D3D",
    60: "#494949",
    70: "#565656",
    80: "#636363",
    90: "#717171",
    100: "#7F7F7F",
    110: "#8D8D8D",
    120: "#9B9B9B",
    130: "#AAAAAA",
    140: "#B9B9B9",
    150: "#C8C8C8",
    160: "#D7D7D7"
};

const lightTheme: Theme = {
    ...createLightTheme(fumbleTheme),
};

const darkTheme: Theme = {
    ...createDarkTheme(fumbleTheme),
};


darkTheme.colorBrandForeground1 = fumbleTheme[110];
darkTheme.colorBrandForeground2 = fumbleTheme[120];

export { lightTheme, darkTheme };